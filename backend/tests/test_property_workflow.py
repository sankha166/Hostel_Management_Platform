"""Run with KYC_TEST_DATABASE_URL pointing to a disposable local PostgreSQL database."""

import os
from uuid import uuid4
import pytest
from fastapi.testclient import TestClient


@pytest.mark.skipif(not os.getenv("KYC_TEST_DATABASE_URL"), reason="Requires disposable PostgreSQL")
def test_property_workflow(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", os.environ["KYC_TEST_DATABASE_URL"])
    from server import app
    from lib.db import db
    from lib.authz import current_member
    from lib.util import today_iso
    from routers import payments

    monkeypatch.setattr(payments, "schedule_receipt", lambda *_: None)
    pid = str(uuid4())
    rows = [
        dict(role=role, user_id=str(uuid4()), email=f"{i}{pid}@example.com", full_name=f"Resident {i}")
        for i, role in enumerate(["owner", "student", "student", "owner"])
    ]
    owner, student, other, outsider = rows

    async def principal():
        return who

    who = owner
    monkeypatch.setitem(app.dependency_overrides, current_member, principal)
    base = "/api/owner/properties/" + pid

    async def seed():
        await db.users.insert_many(rows)
        await db.properties.insert_one(
            dict(id=pid, owner_id=owner["user_id"], status="active", name="Test House", city="Kolkata")
        )

    with TestClient(app) as c:
        c.portal.call(seed)

        def post(path, body=None, status=200):
            res = c.post(path, json=body)
            assert res.status_code == status, res.text[:200]
            return res.json()

        room = post(base + "/rooms", dict(room_number="201", room_type="double", rent_amount=5000))
        rules = dict(
            quick=True,
            listed=False,
            advances={"double": 500},
            deposits={"double": 800},
            offers={"*": dict(percent=10, start=today_iso(), end=today_iso())},
            receipt=dict(brand="Example House", manual=True),
        )
        assert c.put(base + "/rules", json=rules).is_success
        assert c.get("/api/properties/" + pid).status_code == 404
        who = outsider
        assert c.put(base + "/rules", json=rules).status_code == 404
        who = owner
        rules["listed"] = True
        assert c.put(base + "/rules", json=rules).is_success
        assert c.get("/api/properties/" + pid).json()["price_from"] == 4500
        pdf = c.post(base + "/preview", json=rules["receipt"])
        assert pdf.content.startswith(b"%PDF")
        invite = dict(room_id=room["id"], bed=2, email=student["email"], move_in=today_iso())
        bid = post(base + "/invite", invite)["id"]
        assert c.delete(base + "/category?name=double").status_code == 409
        link = "/api/student/invitations/" + bid
        who = other
        post(link, dict(accept=False), 404)
        who = student
        post(link, dict(accept=False))
        who = owner
        bid = post(base + "/invite", invite)["id"]
        link = "/api/student/invitations/" + bid
        who = student
        post(link, dict(accept=True, signature="wrong"), 422)
        sid = post(link, dict(accept=True, signature=student["full_name"]))["stay_id"]
        post(link, dict(accept=True, signature=student["full_name"]), 404)
        assert c.get("/api/student/dashboard").json()["stay"]["bed"] == 2
        assert c.get("/api/pdf/agreement/" + sid).content.startswith(b"%PDF")
        charges = c.get("/api/student/payments").json()
        assert sorted(x["amount"] for x in charges) == [500, 800, 4000]
        pay = next(x["id"] for x in charges if x["amount"] == 4000)
        who = owner
        assert c.get(base).json()["rooms"][0]["beds"] == {"2": sid}
        assert c.delete(base).status_code == 409
        assert c.delete("/api/owner/rooms/" + room["id"]).status_code == 409
        post("/api/owner/payments/" + pay + "/record-cash")
        assert c.get("/api/pdf/receipt/" + pay).status_code == 409
        req = next(x for x in c.get("/api/owner/payments").json() if x["id"] == pay)["cash_request"]
        body = dict(accept=True, signature=student["full_name"], request_id=req)
        action = "/api/student/payments/" + pay + "/cash"
        who = other
        post(action, body, 404)
        who = student
        post(action, body)
        post(action, body, 404)
        who = owner
        res = c.post(
            "/api/owner/payments/" + pay + "/receipt",
            files={"file": ("test.pdf", pdf.content, "application/pdf")},
        )
        assert res.is_success, res.text
        who = student
        assert c.get("/api/pdf/receipt/" + pay).content == pdf.content
        who = other
        assert c.get("/api/pdf/receipt/" + pay).status_code == 404
        assert post("/api/bookings", dict(property_id=pid, room_id=room["id"]))["status"] == "approved"
        assert c.get("/api/student/stay").json()["bed"] == 1
        assert c.get("/api/properties/" + pid).json()["beds_available"] == 0
        x = c.get("/api/student/stay").json()
        post("/api/student/stays/" + x["id"] + "/sign", dict(name=other["full_name"]))
        who = owner
        post("/api/owner/stays/" + sid + "/checkout", status=409)
        assert post("/api/owner/payments/generate-rents")["created"] == 0
        rules["receipt"]["manual"] = False
        assert c.put(base + "/rules", json=rules).is_success
        for charge in charges:
            if charge["id"] == pay:
                continue
            who = owner
            payid = charge["id"]
            post("/api/owner/payments/" + payid + "/record-cash")
            who = student
            row = next(x for x in c.get("/api/student/payments").json() if x["id"] == payid)
            post("/api/student/payments/" + payid + "/cash", {**body, "request_id": row["cash_request"]})
            assert c.get("/api/pdf/receipt/" + payid).content.startswith(b"%PDF")
        who = owner
        assert post("/api/owner/payments/generate-rents")["created"] == 0
        post("/api/owner/stays/" + sid + "/checkout")
        assert c.get("/api/properties/" + pid).json()["beds_available"] == 1
        custom = post(
            base + "/rooms",
            dict(room_number="202", room_type="custom", label="Suite", rent_amount=3000, beds_total=4),
        )
        assert c.get("/api/properties/" + pid).json()["price_from"] == 2700
        assert c.delete(base + "/category?name=Suite").is_success
        assert c.get("/api/properties/" + pid).json()["price_from"] == 4500
