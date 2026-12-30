import io
import os
import uuid

import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image

from lib import owner_files
from lib.authz import owner_member
from lib.db import PostgresDatabase
from routers import kyc
from prepare_previews import prepare


@pytest.mark.skipif(not os.getenv("KYC_TEST_DATABASE_URL"), reason="Requires disposable PostgreSQL")
def test_public_variants_and_private_boundaries(monkeypatch):
    from contextlib import asynccontextmanager

    database = PostgresDatabase(os.environ["KYC_TEST_DATABASE_URL"])
    monkeypatch.setattr(kyc, "db", database)
    monkeypatch.setattr(owner_files, "db", database)
    uid = str(uuid.uuid4())

    @asynccontextmanager
    async def lifespan(app):
        await database.open()
        try:
            yield
        finally:
            ids = await database.files.distinct("id", {"uploader_id": uid})
            async with database.connection() as conn:
                await conn.execute("DELETE FROM rn_file_objects WHERE file_id = ANY(%s)", (ids,))
            await database.files.delete_many({"uploader_id": uid})
            await database.close()

    app = FastAPI(lifespan=lifespan)
    app.include_router(kyc.router, prefix="/api")
    app.dependency_overrides[owner_member] = lambda: {"user_id": uid, "role": "owner"}
    with TestClient(app) as client:
        def upload(data, purpose="property_image"):
            return client.post("/api/owner/files", files={"file": ("photo.jpg", data, "image/jpeg")},
                               data={"purpose": purpose})

        raw = io.BytesIO()
        im = Image.effect_noise((2048, 1280), 25)
        exif = Image.Exif()
        exif[270] = "private description"
        im.save(raw, "JPEG", quality=93, exif=exif)
        assert upload(b"\xff\xd8\xfftruncated").status_code == 422
        result = upload(raw.getvalue())
        assert result.status_code == 200, result.text
        url = result.json()["url"]
        full = client.get(url)
        small = client.get(url + "?size=card")
        assert len(small.content) < len(full.content) < len(raw.getvalue())
        for response, width in [(small, 600), (full, 1600)]:
            assert response.headers["content-type"] == "image/webp"
            assert response.headers["x-rn-public-photo"] == "1"
            with Image.open(io.BytesIO(response.content)) as photo:
                assert photo.width == width and not photo.getexif()
        assert client.get(url + "?size=9999").status_code == 404
        private = upload(raw.getvalue(), "kyc_doc").json()["id"]
        assert client.get("/api/public/images/" + private + "?size=card").status_code == 404

        # Existing files without previews remain available.
        fid = str(uuid.uuid4())
        client.portal.call(database.store_owner_file, {
            "id": fid, "is_deleted": False, "uploader_id": uid, "purpose": "property_image",
            "content_type": "image/jpeg",
        }, raw.getvalue())
        path = "/api/public/images/" + fid + "?size=card"
        card = client.get(path)
        assert card.headers["content-type"] == "image/webp"
        assert len(card.content) < len(raw.getvalue())
        assert client.get(path.split("?")[0]).content == raw.getvalue()
        with psycopg.connect(os.environ["KYC_TEST_DATABASE_URL"], autocommit=True) as conn:
            stored = conn.execute("SELECT content FROM rn_listing_previews WHERE file_id = %s", (fid,)).fetchone()
            assert bytes(stored[0]) == card.content
            assert client.get(path).content == card.content
            conn.execute("DELETE FROM rn_listing_previews WHERE file_id = %s", (fid,))
            assert prepare(conn)[1] == 0
            assert prepare(conn, apply=True)[1] >= 1
            assert prepare(conn, apply=True)[1] == 0
            assert not conn.execute("SELECT 1 FROM rn_listing_previews WHERE file_id = %s", (private,)).fetchone()
            assert client.get(path.split("?")[0]).content == raw.getvalue()
            assert len(client.get(path).content) < len(raw.getvalue())
        client.portal.call(database.files.update_one, {"id": fid}, {"$set": {"is_deleted": True}})
        assert client.get(path).status_code == 404
