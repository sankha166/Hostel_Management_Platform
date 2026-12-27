"""Integration coverage for the owner finance portal, with disposable PostgreSQL."""
import os
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient


@pytest.mark.skipif(not os.getenv("KYC_TEST_DATABASE_URL"), reason="Requires disposable PostgreSQL")
def test_owner_finance_portal(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", os.environ["KYC_TEST_DATABASE_URL"])
    from server import app
    from lib.authz import current_member
    from lib.db import db
    from lib.util import today_iso

    pid, sid, pay_id = (str(uuid4()) for _ in range(3))
    owner, student, outsider = [
        dict(user_id=str(uuid4()), role=role, full_name=role.title(), email=f"{uuid4().hex}@example.test")
        for role in ("owner", "student", "owner")
    ]
    who = owner

    async def principal():
        return who

    monkeypatch.setitem(app.dependency_overrides, current_member, principal)
    scope = dict(owner_id=owner["user_id"], student_id=student["user_id"], property_id=pid,
                 student_name="Student", property_name="Test Hostel")

    async def seed():
        await db.users.insert_many([owner, student, outsider])
        await db.properties.insert_one(dict(id=pid, name="Test Hostel", owner_id=owner["user_id"], status="active"))
        await db.stays.insert_one(dict(id=sid, **scope, status="active", room_number="201", bed=1,
                                      created_at=today_iso(), check_in=today_iso()))
        await db.payments.insert_one(dict(id=pay_id, **scope, stay_id=sid, type="rent", description="Rent",
                                         status="pending", amount=3000, due_date=today_iso()))

    with TestClient(app) as client:
        client.portal.call(seed)
        base = f"/api/owner/properties/{pid}"
        account_url = base + "/accounts"
        profile_url = base + "/tenant-profile/" + student["user_id"]
        reminder_url = f"/api/owner/payments/{pay_id}/reminder"
        bank = dict(kind="bank", label="Test bank", holder="Test account", number="123456789012",
                    ifsc="ABCD0123456", account_type="current")
        assert client.post(account_url, json=bank).is_success
        assert client.post(account_url, json=dict(kind="upi", label="UPI", upi="test@bank", primary=True)).is_success
        accounts = client.get(account_url).json()
        assert accounts[0]["kind"] == "upi" and accounts[0]["primary"]
        saved = next(a for a in accounts if a["kind"] == "bank")
        assert saved["number"] == "•••• 9012" and saved["account_type"] == "current"
        assert client.post(account_url + "/" + saved["id"] + "/primary").is_success
        assert client.get(account_url).json()[0]["id"] == saved["id"]
        profile = client.get(profile_url).json()
        assert profile["resident"]["full_name"] == "Student"
        assert profile["stays"][0]["id"] == sid
        assert profile["payments"][0]["id"] == pay_id
        assert client.get(profile_url + "-unknown").status_code == 404
        assert client.post(reminder_url).is_success
        assert client.post(reminder_url).status_code == 409
        who = outsider
        assert client.get(account_url).status_code == 404
        assert client.get(profile_url).status_code == 404
        assert client.post(reminder_url).status_code == 404
        who = student
        options = client.get(f"/api/student/payments/{pay_id}/accounts").json()["accounts"]
        assert options[0]["id"] == saved["id"] and options[0]["number"] == bank["number"]
        assert client.get(profile_url).status_code == 403
        # A verified transfer must keep its original masked destination even if removed.
        import io
        from pypdf import PdfReader
        from routers import payments

        monkeypatch.setattr(payments, "schedule_receipt", lambda *_: None)
        transfer = {"account_id": saved["id"], "reference": "UTR999999"}
        assert client.post(f"/api/student/payments/{pay_id}/transfer", json=transfer).is_success
        assert client.get(f"/api/receipts/{pay_id}").status_code == 409
        who = owner
        assert client.delete(account_url + "/" + saved["id"]).is_success
        pending = next(row for row in client.get("/api/owner/payments").json() if row["id"] == pay_id)
        review = {"accept": True, "reference": transfer["reference"], "review_id": pending["review_id"],
                  "strokes": [[[10, 12], [115, 77], [128, 22]]]}
        assert client.post(f"/api/owner/payments/{pay_id}/review", json=review).is_success
        pdf = client.get(f"/api/pdf/receipt/{pay_id}")
        assert pdf.status_code == 200
        text = PdfReader(io.BytesIO(pdf.content)).pages[0].extract_text()
        assert "Ending 9012" in text and bank["number"] not in text
        assert "ABCD0123456" in text and "UTR999999" in text
        assert "201 / Bed 1" in text and "IST" in text
        assert client.get(f"/api/receipts/{pay_id}").json()["room"] == "201"
        who = student
        assert client.get(f"/api/receipts/{pay_id}").is_success
        who = outsider
        assert client.get(f"/api/receipts/{pay_id}").status_code == 404
        who = owner
        assert client.get(account_url).json()[0]["primary"]
