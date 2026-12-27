"""Opt-in integration test against a disposable PostgreSQL database.

Run: KYC_TEST_DATABASE_URL=postgresql://... pytest tests/test_kyc_lifecycle.py
Only synthetic data is created; use a test database, never production.
"""
import base64
import os
import subprocess
import sys
import uuid
from contextlib import asynccontextmanager
from copy import deepcopy
from pathlib import Path

import pytest
from fastapi import FastAPI, HTTPException, Request
from fastapi.testclient import TestClient

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/nFcAAAAASUVORK5CYII=")


def test_full_api_import():
    """Catch cross-router import regressions that isolated KYC apps cannot see."""
    env = {**os.environ, "DATABASE_URL": "postgresql://test:test@127.0.0.1:5432/test"}
    result = subprocess.run(
        [sys.executable, "-c",
         "from server import app; assert '/api/owner/files' in app.openapi()['paths']"],
        cwd=Path(__file__).resolve().parents[1], env=env, capture_output=True, text=True, timeout=30,
    )
    assert result.returncode == 0, result.stderr


@pytest.mark.skipif(not os.getenv("KYC_TEST_DATABASE_URL"), reason="Requires disposable PostgreSQL database")
def test_upload_to_admin_decision(monkeypatch):
    url = os.environ["KYC_TEST_DATABASE_URL"]
    monkeypatch.setenv("DATABASE_URL", url)
    monkeypatch.setenv("OWNER_FILE_STORAGE", "postgres")
    from lib import notify, owner_files
    from lib.authz import current_member
    from lib.db import PostgresDatabase
    from routers import kyc, me, properties
    from tests.test_kyc_validation import solo

    test_db = PostgresDatabase(url)
    suffix = uuid.uuid4().hex
    owner, other, admin = [f"kyc-test-{role}-{suffix}" for role in ("owner", "other", "admin")]
    principals = {
        owner: {"user_id": owner, "role": "owner", "full_name": "Test owner", "email": f"{owner}@example.test"},
        other: {"user_id": other, "role": "owner", "full_name": "Other owner", "email": f"{other}@example.test"},
        admin: {"user_id": admin, "role": "admin", "full_name": "Test reviewer", "email": f"{admin}@example.test"},
    }
    monkeypatch.setattr(kyc, "db", test_db)
    monkeypatch.setattr(owner_files, "db", test_db)
    monkeypatch.setattr(notify, "db", test_db)
    monkeypatch.setattr(me, "db", test_db)
    monkeypatch.setattr(properties, "db", test_db)

    async def no_email(*args, **kwargs):
        return None

    monkeypatch.setattr(kyc, "decision_email", no_email)

    @asynccontextmanager
    async def lifespan(_app):
        await test_db.open()
        for principal in principals.values():
            await test_db.users.insert_one(principal)
        await test_db.properties.insert_one({"id": "kyc-test-property-"+suffix, "owner_id": owner,
                                             "owner_name": "Test owner", "contact_phone": "9888877777", "status": "active"})
        try:
            yield
        finally:
            file_ids = await test_db.files.distinct("id", {"uploader_id": {"$in": [owner, other]}})
            async with test_db._pool.connection() as conn:
                await conn.execute("DELETE FROM rn_file_objects WHERE file_id = ANY(%s)", (file_ids,))
            for collection, query in [
                (test_db.files, {"uploader_id": {"$in": [owner, other]}}),
                (test_db.owner_kyc, {"owner_id": owner}),
                (test_db.properties, {"owner_id": owner}),
                (test_db.notifications, {"user_id": {"$in": [owner, other, admin]}}),
                (test_db.users, {"user_id": {"$in": [owner, other, admin]}}),
            ]:
                await collection.delete_many(query)
            await test_db.close()

    app = FastAPI(lifespan=lifespan)
    app.include_router(kyc.router, prefix="/api")
    app.include_router(me.router, prefix="/api")
    app.include_router(properties.router, prefix="/api")

    async def principal(request: Request):
        uid = request.headers.get("x-test-principal")
        if uid not in principals:
            raise HTTPException(401, "Sign in required")
        return await test_db.users.find_one({"user_id": uid})

    app.dependency_overrides[current_member] = principal

    def h(uid):
        return {"x-test-principal": uid}

    with TestClient(app) as c:
        def upload(uid=owner, content=PNG, mime="image/png"):
            return c.post("/api/owner/files", headers=h(uid),
                          files={"file": ("test.png", content, mime)}, data={"purpose": "kyc_doc"})

        assert c.get("/api/owner/files/status").status_code == 401
        status = c.get("/api/owner/files/status", headers=h(owner))
        assert status.status_code == 200 and status.json()["ready"] is True
        assert status.json()["upload_api"] == "postgres-v2"
        assert status.json()["storage_backend"] == "postgres"
        assert status.headers["cache-control"] == "no-store"
        # Incorrect legacy provider configuration must be diagnosed without
        # sending any credentials or making an external network request.
        monkeypatch.setenv("OWNER_FILE_STORAGE", "emergent")
        monkeypatch.delenv("EMERGENT_LLM_KEY", raising=False)
        status = c.get("/api/owner/files/status", headers=h(owner))
        assert status.json()["ready"] is False
        assert upload().status_code == 503
        monkeypatch.setenv("OWNER_FILE_STORAGE", "postgres")

        assert upload(content=b"").status_code == 422
        assert upload(content=b"<html>not an image</html>").status_code == 415
        assert upload(content=PNG, mime="application/pdf").status_code == 415
        assert upload(content=PNG+b"x"*(8*1024*1024)).status_code == 413
        assert c.post("/api/owner/files", files={"file": ("test.png", PNG, "image/png")}, data={"purpose": "kyc_doc"}).status_code==401
        ids = {}
        for field in ("photo", "id_proof_front", "id_proof_back", "pan_card"):
            r = upload()
            assert r.status_code == 200, r.text
            ids[field] = r.json()["id"]
        photo_path = "/api/files/"+ids["photo"]
        opened = c.get(photo_path, headers=h(owner))
        assert opened.content == PNG and opened.headers["cache-control"] == "private, no-store"
        assert c.get(photo_path, headers=h(other)).status_code == 404
        assert c.get(photo_path, headers=h(admin)).status_code == 404
        assert c.get("/api/public/images/"+ids["photo"]).status_code == 404

        draft = solo().model_dump()
        draft["docs"].update(ids)
        draft["personal"]["whatsapp"] = "+91 90000 11111"
        saved = c.put("/api/owner/kyc", headers=h(owner), json=draft)
        assert saved.status_code == 200, saved.text
        def public_contacts():
            listing_id = "kyc-test-property-" + suffix
            card = next(x for x in c.get("/api/properties/search").json()["items"] if x["id"] == listing_id)
            listing = c.get("/api/properties/" + listing_id).json()
            for item in (card, listing):
                assert item["contact_phone"] == "9888877777"
                assert "personal" not in item and "alt_phone" not in item
            assert card["contact_whatsapp"] == listing["contact_whatsapp"]
            return card["contact_whatsapp"]

        assert public_contacts() == ""
        assert saved.json()["personal"]["email"] == principals[owner]["email"]
        assert not any(k["owner_id"]==owner for k in c.get("/api/admin/kyc?status=all", headers=h(admin)).json())
        assert c.get("/api/admin/kyc",headers=h(other)).status_code == 403
        assert c.post("/api/owner/kyc/submit",headers=h(owner),json={"consent":False}).status_code==422

        sent = c.post("/api/owner/kyc/submit",headers=h(owner),json={"consent":True})
        assert sent.status_code == 200, sent.text
        assert sent.json()["status"]=="pending"
        assert c.get(photo_path,headers=h(admin)).content==PNG
        assert c.put("/api/owner/kyc",headers=h(owner),json=draft).status_code==409
        pending = next(k for k in c.get("/api/admin/kyc",headers=h(admin)).json() if k["owner_id"]==owner)
        assert pending["docs"]["photo"]==ids["photo"] and pending["consented_at"]
        assert pending["business"]["brand_name"]==draft["business"]["brand_name"]
        assert "review_snapshot" not in pending

        reject = c.post(f"/api/admin/kyc/{owner}/reject",headers=h(admin),json={"reason":"Replace the blurry photograph."})
        assert reject.status_code==200,reject.text
        assert c.get("/api/owner/kyc",headers=h(owner)).json()["rejection_reason"]=="Replace the blurry photograph."
        replacement = upload().json()["id"]
        revised=deepcopy(draft)
        revised["docs"]["photo"]=replacement
        revised["business"]["brand_name"]="Updated test brand"
        assert c.put("/api/owner/kyc",headers=h(owner),json=revised).status_code==200
        previous=next(k for k in c.get("/api/admin/kyc?status=rejected",headers=h(admin)).json() if k["owner_id"]==owner)
        assert previous["business"]["brand_name"]==draft["business"]["brand_name"]
        assert c.get("/api/files/"+replacement,headers=h(admin)).status_code==404
        assert c.get(photo_path,headers=h(admin)).status_code==200
        assert c.post("/api/owner/kyc/submit",headers=h(owner),json={"consent":True}).status_code==200
        assert c.get("/api/files/"+replacement,headers=h(admin)).content==PNG
        assert c.get(photo_path,headers=h(admin)).status_code==404
        approved=c.post(f"/api/admin/kyc/{owner}/verify",headers=h(admin))
        assert approved.status_code==200,approved.text
        final=c.get("/api/owner/kyc",headers=h(owner)).json()
        assert final["status"]=="verified" and final["host_code"].startswith("RN-HOST-")
        assert final["business"]["brand_name"]=="Updated test brand"
        assert [e["action"] for e in final["history"]]==["submitted","rejected","submitted","verified"]
        assert c.post(f"/api/admin/kyc/{owner}/verify",headers=h(admin)).status_code==409
        assert c.put("/api/owner/kyc",headers=h(owner),json=revised).status_code==409
        # The same stored bytes are available after later reads, not in a process-local cache.
        assert c.get("/api/files/"+replacement,headers=h(owner)).content==PNG

        code = final["host_code"]
        assert public_contacts() == final["personal"]["whatsapp"] == "+91 90000 11111"
        contacts = {"alt_phone": "9876543210", "business_email": "support@example.com", "description": "New introduction"}
        assert c.patch("/api/owner/kyc/profile", headers=h(owner), json={**contacts, "full_name": "Bypass"}).status_code == 422
        assert c.patch("/api/me", headers=h(owner), json={"full_name": "Bypass"}).status_code == 409
        assert c.post("/api/me/bootstrap", headers=h(owner), json={"role":"owner","full_name":"Bypass"}).status_code == 409
        assert c.patch("/api/owner/kyc/profile", headers=h(owner), json={**contacts, "business_email": "invalid"}).status_code == 422
        assert c.patch("/api/owner/kyc/profile", headers=h(owner), json={**contacts, "whatsapp": "bad"}).status_code == 422
        contacts["whatsapp"] = "9123456789"
        edited=c.patch("/api/owner/kyc/profile", headers=h(owner), json=contacts)
        assert edited.status_code==200, edited.text
        edited=edited.json()
        assert public_contacts() == contacts["whatsapp"]
        assert c.patch("/api/owner/kyc/profile", headers=h(owner), json={**contacts, "whatsapp": ""}).is_success
        assert public_contacts() == ""
        assert edited["status"]=="verified" and edited["host_code"]==code
        assert edited["personal"]["alt_phone"]==contacts["alt_phone"] and edited["business"]["description"]==contacts["description"]
        assert edited["identity"]==final["identity"] and edited["docs"]==final["docs"]
        assert edited["history"][-1]["action"]=="profile_updated"
        admin_view=next(k for k in c.get("/api/admin/kyc?status=verified",headers=h(admin)).json() if k["owner_id"]==owner)
        assert admin_view["business"]["business_email"]==contacts["business_email"]

        new_photo=upload().json()["id"]
        revision={key:deepcopy(edited[key]) for key in ("personal","address","business","identity","docs")}
        revision["personal"]["full_name"]="Revised Owner"
        revision["personal"]["email"]="cannot-change@example.com"
        revision["docs"]["photo"]=new_photo
        revision["business"]["brand_name"]="Revised hostel"
        saved_revision=c.put("/api/owner/kyc/reverification", headers=h(owner), json=revision)
        assert saved_revision.status_code==200,saved_revision.text
        saved_revision=saved_revision.json()
        assert saved_revision["status"]=="verified" and saved_revision["host_code"]==code
        assert saved_revision["personal"]["full_name"]==edited["personal"]["full_name"]
        assert saved_revision["revision_draft"]["personal"]["email"]==principals[owner]["email"]
        assert saved_revision["revision_draft"]["docs"]["photo"]==new_photo
        assert c.get("/api/files/"+new_photo,headers=h(admin)).status_code==404
        admin_view=next(k for k in c.get("/api/admin/kyc?status=verified",headers=h(admin)).json() if k["owner_id"]==owner)
        assert admin_view["revision_draft"] is None and admin_view["docs"]["photo"]==replacement
        assert c.patch("/api/owner/kyc/profile",headers=h(owner),json=contacts).status_code==409
        assert c.get("/api/me",headers=h(owner)).json()["profile"]["kyc_status"]=="verified"
        discarded=c.delete("/api/owner/kyc/reverification",headers=h(owner)).json()
        assert discarded["revision_draft"] is None and discarded["status"]=="verified"
        assert discarded["docs"]["photo"]==replacement
        assert c.post("/api/owner/kyc/reverification/submit",headers=h(owner),json={"details":revision,"consent":False}).status_code==422
        assert c.put("/api/owner/kyc/reverification",headers=h(owner),json=revision).status_code==200
        submitted_revision=c.post("/api/owner/kyc/reverification/submit",headers=h(owner),json={"details":revision,"consent":True})
        assert submitted_revision.status_code==200,submitted_revision.text
        assert submitted_revision.json()["status"]=="pending" and submitted_revision.json()["host_code"]==code
        assert submitted_revision.json()["revision_draft"] is None
        assert submitted_revision.json()["history"][-1]["action"]=="reverification_submitted"
        assert c.get("/api/me",headers=h(owner)).json()["profile"]["full_name"]==edited["personal"]["full_name"]
        listing=c.get("/api/owner/properties",headers=h(owner)).json()[0]
        assert listing["status"]=="active" and listing["owner_name"]==edited["personal"]["full_name"]
        assert c.get("/api/files/"+new_photo,headers=h(admin)).content==PNG
        assert c.patch("/api/owner/kyc/profile",headers=h(owner),json=contacts).status_code==409
        assert c.delete("/api/owner/kyc/reverification",headers=h(owner)).status_code==409
        assert c.post(f"/api/admin/kyc/{owner}/reject",headers=h(admin),json={"reason":"Confirm the revised name."}).status_code==200
        resaved=c.put("/api/owner/kyc",headers=h(owner),json=revision)
        assert resaved.json()["host_code"]==code
        assert c.post("/api/owner/kyc/submit",headers=h(owner),json={"consent":True}).status_code==200
        reapproved=c.post(f"/api/admin/kyc/{owner}/verify",headers=h(admin))
        assert reapproved.status_code==200 and reapproved.json()["host_code"]==code
        assert c.get("/api/me",headers=h(owner)).json()["profile"]["full_name"]=="Revised Owner"
        listing=c.get("/api/owner/properties",headers=h(owner)).json()[0]
        assert listing["status"]=="active" and listing["owner_name"]=="Revised Owner"
