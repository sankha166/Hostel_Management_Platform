"""Exercise real cookies, scoped dashboard reads, and profile photo privacy."""
from io import BytesIO
import os
from uuid import uuid4

from fastapi.testclient import TestClient
from PIL import Image
import pytest

pytestmark = pytest.mark.skipif(not os.getenv("KYC_TEST_DATABASE_URL"), reason="Requires disposable PostgreSQL")


def test_portal_photos_and_alerts(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", os.environ["KYC_TEST_DATABASE_URL"])
    monkeypatch.setenv("APP_ENV", "test")
    from server import app
    from lib.db import db

    with TestClient(app, base_url="https://testserver") as client:
        def register(role):
            user = dict(email=f"{uuid4().hex}@example.com", full_name="Test Name",
                        role=role, password="For tests only 123")
            response = client.post("/api/auth/register", json=user)
            assert response.is_success, response.text
            return response.json()["profile"]["user_id"], {"email": user["email"], "password": user["password"]}

        owner, login = register("owner")
        client.post("/api/auth/logout")
        student, student_login = register("student")
        buf = BytesIO()
        Image.new("RGB", (294, 180), "teal").save(buf, "PNG")
        upload = {"file": ("display.png", buf.getvalue(), "image/png")}
        bad = client.post("/api/me/avatar", files={"file": ("doc.png", b"unreadable", "image/png")})
        assert bad.status_code == 422
        assert client.post("/api/student/admission/photo", files=upload).is_success
        client.post("/api/auth/logout")
        signed_in = client.post("/api/auth/login", json=student_login).json()
        assert signed_in["profile"]["avatar_url"].startswith("/api/student/admission/photo?")
        response = client.post("/api/me/avatar", files=upload)
        assert response.is_success, response.text
        url = response.json()["profile"]["avatar_url"]
        assert url.startswith("/api/avatars/")
        assert client.get("/api/me").json()["profile"]["avatar_url"] == url
        avatar = client.get(url)
        assert Image.open(BytesIO(avatar.content)).size == (160, 160)
        assert "private" in avatar.headers["cache-control"]
        pid = uuid4().hex

        async def seed():
            await db.properties.insert_one(dict(id=pid, name="Campus Home", city="Kolkata",
                                                 owner_id=owner, status="active"))
            await db.notifications.insert_many([
                dict(id=uuid4().hex, user_id=student, title="Update", read=False,
                     link="/student/stay?tab=" + ("bills" if i % 2 else "report"))
                for i in range(32)
            ])

        client.portal.call(seed)
        assert client.post(f"/api/student/properties/{pid}/conversation").is_success
        items = client.get("/api/notifications").json()
        assert items["stay_counts"] == {"report": 16, "bills": 16}
        assert items["unread"] == 32 and len(items["items"]) == 30
        assert client.post("/api/notifications/read-all").is_success
        assert client.get("/api/notifications").json()["unread"] == 0
        client.post("/api/auth/logout")
        assert client.get(url).status_code == 401
        assert client.post("/api/auth/login", json=login).is_success
        assert client.get("/api/conversations").json()[0]["peer_avatar_url"] == url
        assert client.get(url).status_code == 200
        assert client.get("/api/student/admission/photo").status_code == 403
        client.post("/api/auth/logout")
        assert client.post("/api/auth/login", json=student_login).is_success
        assert client.delete("/api/me/avatar").is_success
        assert client.get(url).status_code == 404


def test_property_totals_and_overdue_scope(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", os.environ["KYC_TEST_DATABASE_URL"])
    monkeypatch.setenv("APP_ENV", "test")
    from server import app
    from lib.db import db, PostgresCollection
    from lib.authz import current_member

    owner = {"user_id": uuid4().hex, "role": "owner"}
    ids = [uuid4().hex for _ in range(13)]
    pay_ids = [uuid4().hex for _ in ids]

    async def seed():
        for i, prop in enumerate(ids):
            uid = owner["user_id"] if i else "unrelated"
            await db.properties.insert_one(dict(id=prop, name=prop, owner_id=uid, status="active"))
            await db.rooms.insert_one(dict(id=uuid4().hex, property_id=prop, status="active", room_type="double",
                                           rent_amount=3200, beds_total=2, beds_occupied=1))
            await db.payments.insert_one(dict(id=pay_ids[i], owner_id=uid, property_id=prop, status="pending",
                                              student_id="fixture", due_date="2022-01-01", review_pending=i == 2,
                                              amount=100 + i))
            await db.payments.insert_one(dict(id=uuid4().hex, owner_id=uid, student_id="fixture",
                                              property_id=prop, status="paid", amount=700 + i))

    monkeypatch.setitem(app.dependency_overrides, current_member, lambda: owner)
    with TestClient(app) as client:
        client.portal.call(seed)
        reads = []
        fetch = PostgresCollection._fetch

        async def counted(self, *args, **kwargs):
            reads.append(self.name)
            return await fetch(self, *args, **kwargs)

        monkeypatch.setattr(PostgresCollection, "_fetch", counted)
        data = client.get("/api/owner/properties").json()
        assert len(data) == 12 and ids[0] not in {row["id"] for row in data}
        assert sorted(reads) == ["bookings", "payments", "properties", "rooms"]
        for row in data:
            i = ids.index(row["id"])
            assert row["occupancy"] == 50 and row["beds_available"] == 1
            assert row["collected"] == 700 + i and row["due"] == 100 + i
        assert client.get("/api/owner/payments").is_success
        for i in range(3):
            entry = client.portal.call(db.payments.find_one, {"id": pay_ids[i]})
            assert entry["status"] == ("overdue" if i == 1 else "pending")
