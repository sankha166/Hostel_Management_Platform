"""Run with KYC_TEST_DATABASE_URL pointing to a disposable local PostgreSQL database."""

import os
import base64
from uuid import uuid4
import pytest
from fastapi.testclient import TestClient


@pytest.mark.skipif(not os.getenv("KYC_TEST_DATABASE_URL"), reason="Requires disposable PostgreSQL")
@pytest.mark.parametrize("deferred", [False, True])
def test_property_workflow(monkeypatch, deferred):
    monkeypatch.setenv("DATABASE_URL", os.environ["KYC_TEST_DATABASE_URL"])
    from server import app
    from lib.db import db
    from lib.authz import current_member
    from lib.util import today_iso
    from lib.passwords import hash_password
    from routers import payments

    monkeypatch.setattr(payments, "schedule_receipt", lambda *_: None)
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.delenv("STRIPE_API_KEY", raising=False)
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

    password = uuid4().hex

    async def seed():
        await db.create_auth_account(owner, hash_password(password))
        await db.users.insert_many(rows[1:])
        await db.properties.insert_one(
            dict(id=pid, owner_id=owner["user_id"], status="active", name="Test House", city="Kolkata")
        )

    with TestClient(app) as c:
        c.portal.call(seed)

        def post(path, body=None, status=200):
            res = c.post(path, json=body)
            assert res.status_code == status, res.text[:200]
            return res.json()

        def review_fields(payment_id):
            rows = c.get("/api/owner/payments?property_id=" + pid).json()
            row = next(p for p in rows if p["id"] == payment_id)
            return dict(review_id=row["review_id"], reference=row["review_reference"])

        def complete():
            import io
            from PIL import Image

            photo = io.BytesIO()
            Image.new("RGB", (32, 32), "white").save(photo, format="PNG")
            profile = dict(
                phone="9800000001",
                dob="2004-10-11",
                gender="Other",
                college="Test University",
                course="CSE",
                study_year="Year 2",
                institute_type="College",
                blood_group="Unknown",
                state="West Bengal",
                district="Kolkata",
                pincode="700001",
                college_state="West Bengal",
                college_district="Kolkata",
                college_pincode="700107",
                college_city="Kolkata",
                college_address="Campus Road",
                guardian_relation="Father",
                address="Test Road",
                city="Kolkata",
                guardian_name="Guardian",
                guardian_phone="9900000001",
            )
            assert c.patch("/api/me", json=profile).is_success
            for kind in ["photo", "guardian", "government", "institute", "signature"]:
                assert c.post(
                    "/api/student/admission/" + kind, files={"file": ("a.png", photo.getvalue(), "image/png")}
                ).is_success
            assert c.get("/api/student/admission").json()["ready"]

        def allocate(bid, **placement):
            url = "/api/owner/bookings/" + bid
            snapshot = c.get(url + "/submission").json()
            assert c.get(url + "/submission/government").content.startswith(b"\xff\xd8")
            post(url + "/approve", placement, 409)
            return post(url + "/approve", dict(reviewed=True, submitted_at=snapshot["submitted_at"], **placement))[
                "stay_id"
            ]

        signature = [[[10, 80], [65, 170], [130, 12], [230, 88]]]
        new = dict(name="Test House", city="Kolkata")
        assert c.patch(base, json={**new, "address": "Elsewhere"}).status_code == 409
        assert c.patch(base, json={**new, "docs": {"ownership_doc": "new"}}).status_code == 409
        assert c.patch(base, json={**new, "description": "Updated"}).is_success
        room = post(base + "/rooms", dict(room_number="201", room_type="double", rent_amount=5000))
        rules = dict(
            quick=True,
            listed=False,
            house_rules=["Quiet after 10"],
            auto_verify=False,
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
        pre_accept = c.get(base + "/tenant-profile/" + student["user_id"]).json()
        assert pre_accept["resident"]["phone"] == "" and "guardian_phone" not in pre_accept["resident"]
        link = "/api/student/invitations/" + bid
        who = other
        post(link, dict(accept=False), 404)
        who = student
        post(link, dict(accept=False))
        who = owner
        if deferred:
            group = dict(room_type="double", beds_total=2, label="double", rent_amount=5000)
            invite = dict(room_group=group, email=student["email"], move_in=today_iso(), expected_rent=4500)
        bid = post(base + "/invite", {**invite, "survey_required": True})["id"]
        link = "/api/student/invitations/" + bid
        who = student
        post(link, dict(accept=True, signature="wrong"), 422)
        post(link, dict(accept=True, signature=student["full_name"]), 422)
        complete()
        held = post(link, dict(accept=True, signature=student["full_name"]))
        assert held["status"] == "holding" and c.get("/api/student/stay").json() is None
        assert held["survey_pending"] and bool(held.get("bed")) != deferred
        session = post(
            "/api/payments/checkout", dict(payment_id=held["payment_id"], origin_url="http://localhost:3000")
        )
        post("/api/payments/demo-complete", dict(session_id=session["session_id"]))
        who = owner
        post("/api/owner/bookings/" + bid + "/approve", {}, 409)
        post(
            "/api/owner/payments/" + held["payment_id"] + "/review",
            dict(
                **review_fields(held["payment_id"]),
                accept=True,
                strokes=signature,
                receipt=base64.b64encode(pdf.content).decode(),
            ),
        )
        # Manual verification must still wait for a required survey.
        placement = dict(room_id=room["id"], bed=2) if deferred else {}
        url = "/api/owner/bookings/" + bid
        snapshot = c.get(url + "/submission").json()
        post(url + "/approve", dict(reviewed=True, submitted_at=snapshot["submitted_at"], **placement), 409)
        assert c.get(base).json()["pending_requests"] == 0
        who = student
        survey = dict(sleep="flexible", study="group", food="veg", cleanliness="tidy", noise="quiet")
        assert c.put("/api/student/roommate-profile", json=survey).is_success
        who = owner
        assert c.get(base).json()["pending_requests"] == 1
        sid = allocate(bid, **placement)
        who = student
        post(link, dict(accept=True, signature=student["full_name"]), 404)
        assert c.get("/api/student/dashboard").json()["stay"]["bed"] == 2
        assert c.get("/api/pdf/agreement/" + sid).content.startswith(b"%PDF")
        charges = c.get("/api/student/payments").json()
        assert sorted(x["amount"] for x in charges) == [800, 4500]
        pay = next(x["id"] for x in charges if x["amount"] == 4500)
        request = "/api/student/payments/" + pay + "/request-cash"
        post(request)
        post(request)
        assert c.get("/api/student/payments/" + pay + "/accounts").json()["cash_requested"]
        assert c.get("/api/owner/payment-signature").status_code == 403
        who = other
        post(request, status=404)
        who = owner
        assert c.get(base).json()["rooms"][0]["beds"] == {"2": sid}
        assert c.delete(base).status_code == 409
        assert c.delete("/api/owner/rooms/" + room["id"]).status_code == 409
        post("/api/owner/payments/" + pay + "/record-cash")
        assert c.get("/api/receipts/" + pay).status_code == 409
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
        # Auto-verification is off. A tenant countersignature alone must not release a receipt.
        fields = review_fields(pay)
        path = "/api/owner/payments/" + pay + "/review"
        mark = "/api/owner/payment-signature"
        assert c.get(mark).json()["version"] == ""
        setup = dict(action="save", password=password, strokes=signature)
        post(mark, {**setup, "password": "incorrect"}, 403)
        post(mark, setup)
        old_version = c.get(mark).json()["version"]
        post(mark, {**setup, "version": old_version})
        current = c.get(mark).json()
        who = outsider
        assert c.get(mark).json() == {"version": ""}
        who = owner
        fields.update(accept=True, password=password, saved_signature_id=current["version"])
        post(path, {**fields, "password": "incorrect"}, 403)
        post(path, {**fields, "saved_signature_id": old_version}, 409)
        post(path, {**fields, "receipt": "broken"}, 422)
        post(path, fields)
        post(path, fields, 404)
        post(mark, dict(action="remove", password=password, version=current["version"]))
        assert c.get(mark).json()["version"] == ""
        approval = "/api/payments/" + pay + "/document/approval"
        assert c.get(approval).content == base64.b64decode(current["png"])
        assert c.get("/api/pdf/receipt/" + pay).status_code == 409
        res = c.post(
            "/api/owner/payments/" + pay + "/receipt",
            files={"file": ("test.pdf", pdf.content, "application/pdf")},
        )
        assert res.is_success, res.text
        who = student
        assert c.get("/api/pdf/receipt/" + pay).content == pdf.content
        assert c.get("/api/payments/" + pay + "/document/invoice").status_code == 404
        assert c.get(approval).status_code == 404
        who = other
        assert c.get("/api/receipts/" + pay).status_code == 404
        assert c.get("/api/pdf/receipt/" + pay).status_code == 404
        quote = dict(
            property_id=pid, category="double", priority=True, expected_rent=4500, expected_deposit=800
        )
        listing = c.get("/api/properties/" + pid).json()
        assert listing["house_rules"] == rules["house_rules"] and "room_number" not in listing["rooms"][0]
        post("/api/bookings", {**quote, "expected_rent": 1}, 409)
        post("/api/bookings", quote, 422)
        complete()
        hold = post("/api/bookings", quote)
        assert hold["status"] == "holding" and not c.get("/api/properties/" + pid).json()["rooms"]
        post("/api/bookings/" + hold["id"] + "/release")
        hold = post("/api/bookings", quote)
        charge = hold["payment_id"]
        who = owner
        post(base + "/accounts", dict(kind="upi", label="Host", upi="host@bank"))
        who = other
        link = "/api/student/payments/" + charge
        account = c.get(link + "/accounts").json()["accounts"][0]
        ref = dict(
            reference=uuid4().hex.upper(),
            account_id=account["id"],
            proof=base64.b64encode(pdf.content).decode(),
            note="Test proof",
        )
        who = outsider
        assert c.get(base + "/accounts").status_code == 404
        who = other
        post(link + "/transfer", ref)
        who = outsider
        proof_url = "/api/payments/" + charge + "/document/proof"
        assert c.get(proof_url).status_code == 404
        who = owner
        assert c.get(proof_url).content == pdf.content
        previous = review_fields(charge)
        post(
            "/api/owner/payments/" + charge + "/review",
            dict(**previous, accept=False, note="Check bank reference"),
        )
        who = other
        ref["reference"] = uuid4().hex.upper()
        post(link + "/transfer", ref)
        post(link + "/transfer", ref, 409)
        post("/api/bookings/" + hold["id"] + "/release", status=409)
        who = owner
        review = "/api/owner/payments/" + charge + "/review"
        fields = review_fields(charge)
        post(review, dict(**fields, accept=True), 422)
        post(
            review,
            dict(**fields, accept=True, strokes=signature, receipt=base64.b64encode(pdf.content).decode()),
        )
        post(review, dict(**fields, accept=True, strokes=signature), 404)
        assert c.get("/api/payments/" + charge + "/document/approval").content.startswith(b"\x89PNG")
        assert c.get("/api/pdf/receipt/" + charge).content == pdf.content
        who = outsider
        assert c.get("/api/owner/bookings/" + hold["id"] + "/submission/photo").status_code == 404
        who = owner
        allocate(hold["id"])
        who = other
        assert c.get("/api/student/stay").json()["bed"] == 1
        assert c.get("/api/student/stay").json()["roommates"] == [
            dict(
                name=student["full_name"], bed=2, college="Test University", course="CSE", study_year="Year 2"
            )
        ]
        assert c.get("/api/properties/" + pid).json()["beds_available"] == 0
        x = c.get("/api/student/stay").json()
        post("/api/student/stays/" + x["id"] + "/sign", dict(name=other["full_name"]))
        who = owner
        assert any(
            b.get("source") == "owner" and b["status"] == "approved"
            for b in c.get("/api/owner/bookings?property_id=" + pid).json()
        )
        assert c.get("/api/properties/" + pid).json().get("accounts") is None
        for auto in [False, True]:
            rules.update(auto_verify=auto, receipt=dict(manual=False))
            assert c.put(base + "/rules", json=rules).is_success
            bill = post(
                "/api/owner/payments",
                dict(
                    type="electricity",
                    stay_id=x["id"],
                    due_date=today_iso(),
                    description="Meter",
                    period=today_iso()[:7],
                    amount=99,
                ),
            )
            assert bill["period"] == today_iso()[:7]
            key = bill["id"]
            who = student
            assert c.get("/api/student/payments/" + key + "/accounts").status_code == 404
            who = other
            origin = dict(payment_id=key, origin_url="http://localhost:3000")
            session = post("/api/payments/checkout", origin)
            result = post("/api/payments/demo-complete", dict(session_id=session["session_id"]))
            assert result["payment_status"] == ("paid" if auto else "review")
            post("/api/payments/checkout", origin, status=409)
            who = owner
            if not auto:
                assert c.get("/api/pdf/receipt/" + key).status_code != 200
                post(
                    "/api/owner/payments/" + key + "/review",
                    dict(accept=True, **review_fields(key), strokes=signature),
                )
            verification = c.get("/api/receipts/" + key)
            assert verification.is_success and verification.headers["cache-control"] == "private, no-store"
            summary = verification.json()
            assert summary["id"] == key and summary["time"].endswith("IST") and summary["demo"]
            assert summary["room"] and summary["amount"] == 99 and summary["available"]
            assert "approval_file" not in summary and "receipt_account" not in summary
            receipt_url = "/api/pdf/receipt/" + key
            assert c.get(receipt_url).content.startswith(b"%PDF")
            attachment = {"file": ("receipt.pdf", pdf.content, "application/pdf")}
            assert c.post("/api/owner/payments/" + key + "/receipt", files=attachment).status_code == 409
            assert c.post("/api/owner/payments/" + key + "/invoice", files=attachment).status_code == 404
            who = other
            assert c.get("/api/receipts/" + key).json() == summary
            assert c.get(receipt_url).content.startswith(b"%PDF")
            who = owner
        post("/api/owner/stays/" + x["id"] + "/checkout", status=409)
        assert post("/api/owner/payments/generate-rents")["created"] == 0
        rules["receipt"]["manual"] = False
        assert c.put(base + "/rules", json=rules).is_success
        assert all(
            row["status"] == "paid"
            for row in c.get("/api/owner/payments?property_id=" + pid).json()
            if row.get("stay_id") == sid
        )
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
        post(base + "/rooms", dict(room_number="203", room_type="double", rent_amount=6000))
        types = c.get("/api/properties/" + pid).json()["rooms"]
        assert len(types) == 1 and types[0]["rent_amount"] == 4500 and types[0]["max_price"] == 5400
        assert types[0]["beds_left"] == 3
        assert post("/api/owner/payments/generate-rents?property_id=" + pid)["created"] == 0
