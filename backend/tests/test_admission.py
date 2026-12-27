"""Run against a disposable PostgreSQL database, never the production portal."""

import base64
import io
import os
from uuid import uuid4
import pytest
from fastapi.testclient import TestClient
from PIL import Image


@pytest.mark.skipif(not os.getenv("KYC_TEST_DATABASE_URL"), reason="Requires disposable PostgreSQL")
def test_admission(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", os.environ["KYC_TEST_DATABASE_URL"])
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.delenv("STRIPE_API_KEY", raising=False)
    from server import app
    from lib.db import db
    from lib.authz import current_member
    from lib.util import today_iso
    from routers import payments

    monkeypatch.setattr(payments, "schedule_receipt", lambda *_: None)
    pid = str(uuid4())
    owner, student, mate, outsider = [
        dict(role=role, user_id=str(uuid4()), email=f"{i}{pid}@example.net", full_name=f"Person {i}")
        for i, role in enumerate(["owner", "student", "student", "owner"])
    ]

    async def seed():
        await db.users.insert_many([owner, student, mate, outsider])
        await db.properties.insert_one(
            dict(id=pid, name="Hostel", city="Kolkata", owner_id=owner["user_id"], status="active")
        )

    who = owner

    async def principal():
        return who

    monkeypatch.setitem(app.dependency_overrides, current_member, principal)
    with TestClient(app) as c:
        c.portal.call(seed)

        def post(url, body=None, status=200):
            r = c.post("/api" + url, json=body)
            assert r.status_code == status, r.text[:300]
            return r.json()

        def get(url, status=200):
            r = c.get("/api" + url)
            assert r.status_code == status, r.text[:300]
            return r.json()

        base = "/owner/properties/" + pid
        r1, r2 = [
            post(base + "/rooms", dict(room_number=str(n), room_type="double", rent_amount=n * 10))
            for n in (301, 302)
        ]
        update = dict(
            name="Hostel",
            city="Kolkata",
            category_edits=[
                dict(name="double", original={r1["id"]: [3010, 2], r2["id"]: [3020, 2]}, price=6000)
            ],
        )
        who = outsider
        assert c.patch("/api" + base, json=update).status_code == 404
        who = owner
        assert c.patch("/api" + base, json=update).is_success
        assert c.patch("/api" + base, json=update).status_code == 409
        assert [r["rent_amount"] for r in get(base)["rooms"]] == [6000, 6000]
        today = today_iso()
        rules = {
            "quick": False,
            "deposits": {"double": 1000},
            "auto_verify": True,
            "offers": {"double": dict(target="deposit", percent=15, start=today, end=today)},
        }
        assert c.put("/api" + base + "/rules", json=rules).is_success
        listing = get("/properties/" + pid)["rooms"][0]
        assert (
            listing["rent_amount"] == 6000
            and listing["deposit_amount"] == 850
            and listing["discount_target"] == "deposit"
        )
        quiz = dict(sleep="flexible", study="group", food="veg", cleanliness="tidy", noise="quiet")
        who = mate
        assert c.put("/api/student/roommate-profile", json=quiz).is_success

        async def roommate():
            await db.stays.insert_one(
                dict(
                    id=str(uuid4()),
                    property_id=pid,
                    room_id=r2["id"],
                    bed=1,
                    student_id=mate["user_id"],
                    student_name="Mate",
                    owner_id=owner["user_id"],
                    status="active",
                    resident=dict(phone="PRIVATE", email="PRIVATE", guardian_phone="PRIVATE", college="Test"),
                )
            )
            await db.rooms.update_one({"id": r2["id"]}, {"$inc": {"beds_occupied": 1}})

        c.portal.call(roommate)
        who = student
        assert c.put("/api/student/roommate-profile", json=quiz).is_success
        request = dict(
            property_id=pid,
            category="double",
            expected_rent=6000,
            expected_deposit=850,
            priority=True,
            message="Is a desk included?",
        )
        b = post("/bookings", request)
        assert b["status"] == "new" and not b["payment_id"]
        cid = b["conversation_id"]
        assert post("/student/properties/" + pid + "/conversation")["id"] == cid
        assert get("/conversations")[0]["peer_name"] == owner["full_name"]
        chat = "/conversations/" + cid + "/messages"
        assert "desk" in get(chat)[0]["text"]
        who = outsider
        get(chat, 404)
        post(chat, {"text": "no"}, 404)
        who = owner
        assert get("/conversations")[0]["peer_id"] == student["user_id"]
        row = get("/conversations")[0]
        assert row["unread"] and row["city"] == "Kolkata" and row["peer_role"] == "student"
        post("/conversations/" + cid + "/read/" + row["last_id"])
        assert not get("/conversations")[0]["unread"]
        post(chat, {"text": "Yes, for each resident"})
        post("/owner/bookings/" + b["id"] + "/reject")
        who = student
        assert "Yes" in get(chat)[1]["text"] and "Rejected" in get(chat)[2]["text"]
        b = post("/bookings", {**request, "priority": False})
        assert b["conversation_id"] == cid
        url = "/owner/bookings/" + b["id"]
        who = owner
        assert post(url + "/approve")["status"] == "invited"
        assert get(url + "/options")[0]["match"] == 100
        get(url + "/submission", 404)
        who = student
        assert not get("/student/payments")
        accept = "/student/invitations/" + b["id"]
        answer = dict(accept=True, signature=who["full_name"])
        post(accept, answer, 422)
        assert c.patch(
            "/api/me",
            json=dict(
                phone="1234567890",
                dob="2003-02-15",
                gender="Other",
                address="Test address",
                city="Kolkata",
                college="College",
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
                guardian_phone="1234567899",
                guardian_name="Sample",
            ),
        ).is_success
        image = io.BytesIO()
        Image.new("RGB", (32, 32), "blue").save(image, format="PNG")
        files = {"file": ("photo.png", image.getvalue(), "image/png")}
        assert (
            c.post(
                "/api/student/admission/photo", files={"file": ("bad.jpg", b"bad", "image/jpeg")}
            ).status_code
            == 422
        )
        for kind in ["photo", "signature", "institute", "government", "guardian"]:
            assert c.post("/api/student/admission/" + kind, files=files).is_success
        options = get("/student/admission")
        assert options["ready"] and options["completed"] == options["total"]
        assert get("/health")["student_documents_api"] == 2
        assert c.patch("/api/me", json={"guardian_relation": ""}).is_success
        assert "guardian_relation" in get("/student/admission")["missing"]
        post(accept, answer, 422)
        assert c.patch(
            "/api/me", json={"guardian_relation": "Mother", "alternate_name": "Guardian 2"}
        ).is_success
        assert not get("/student/admission")["ready"]
        assert c.patch("/api/me", json={"alternate_name": "", "full_name": "Updated Name"}).is_success
        assert c.patch("/api/me", json={"blood_group": "bad"}).status_code == 422
        assert c.patch("/api/me", json={"college_pincode": "700"}).status_code == 422
        upload = "/api/student/documents"
        assert (
            c.post(upload, data={"kind": "guardian", "document_type": "College ID"}, files=files).status_code
            == 422
        )
        for key in options["options"]:
            data = {"kind": key, "document_type": options["options"][key][-1]}
            assert c.post(upload, data=data, files=files).is_success
            preview = c.get(upload + "/" + key)
            assert preview.content.startswith(b"\xff\xd8") and "private" in preview.headers["cache-control"]
        pdf = io.BytesIO()
        Image.new("RGB", (32, 32), "green").save(pdf, format="PDF")
        attachment = {"file": ("proof.pdf", pdf.getvalue(), "application/pdf")}
        assert (
            c.post(
                upload, data={"kind": "photo", "document_type": "Recent portrait"}, files=attachment
            ).status_code
            == 422
        )
        assert c.post(
            upload, data={"kind": "address", "document_type": "Utility bill"}, files=attachment
        ).is_success
        assert c.get(upload + "/address").content == pdf.getvalue()
        assert get("/student/admission")["types"]["guardian"] == "Driving licence"
        who = mate
        assert c.get(upload + "/guardian").status_code == 404
        who = owner
        assert c.get(upload + "/photo").status_code == 403
        assert get("/conversations")[0]["peer_name"] == "Updated Name"
        who = student
        held = post(accept, answer)
        pay = held["payment_id"]
        session = post("/payments/checkout", dict(payment_id=pay, origin_url="http://localhost:3000"))
        post("/payments/demo-complete", dict(session_id=session["session_id"]))
        assert get("/student/stay") is None
        assert c.get("/api/pdf/receipt/" + pay).content.startswith(b"%PDF")
        post("/bookings/" + b["id"] + "/release", status=409)
        who = owner
        submitted = get(url + "/submission")
        assert submitted["types"]["address"] == "Utility bill"
        assert c.get("/api" + url + "/submission/address").content == pdf.getvalue()
        assert submitted["profile"]["guardian_relation"] == "Mother"
        stamp = submitted["submitted_at"]
        assignment = dict(room_id=r2["id"], bed=2, check_in=today, reviewed=True, submitted_at=stamp)
        who = student
        post("/student/bookings/" + b["id"] + "/submit")
        who = owner
        post(url + "/approve", assignment, 409)
        assignment["submitted_at"] = get(url + "/submission")["submitted_at"]
        post(url + "/approve", {**assignment, "bed": 1}, 409)
        sid = post(url + "/approve", assignment)["stay_id"]
        post(url + "/approve", assignment, 409)
        emergency = get(base + "/tenant-profile/" + student["user_id"])["resident"]
        assert emergency["guardian_relation"] == "Mother" and emergency["blood_group"] == "Unknown"
        assert "medical_notes" not in emergency
        endpoint = "/owner/stays/" + sid + "/increases"
        pct = dict(
            mode="percent",
            value=5,
            expected_rent=6000,
            note="Annual review",
            attachment=base64.b64encode(image.getvalue()).decode(),
        )
        who = outsider
        post(endpoint, pct, 404)
        who = owner
        post(endpoint, {**pct, "attachment": "bad"}, 422)
        change = post(endpoint, pct)
        assert change["rent"] == 6300
        post(endpoint, pct, 409)
        assert post(endpoint, dict(mode="amount", value=200, expected_rent=6300))["rent"] == 6500
        doc = "/api/stays/" + sid + "/increases/" + change["id"] + "/document"
        who = mate
        assert c.get(doc).status_code == 404
        who = student
        assert c.get(doc).content.startswith(b"%PDF")
        stay = get("/student/stay")
        assert stay["original_rent"] == 6000 and stay["rent_amount"] == 6500 and len(stay["increases"]) == 2
        assert "PRIVATE" not in str(stay["roommates"]) and stay["roommates"][0]["name"] == "Mate"
        assert sorted(x["amount"] for x in get("/student/payments")) == [850, 6000]

        assert stay["beds"] == [{"bed": 1, "status": "occupied"}, {"bed": 2, "status": "mine"}]
        assert set(stay["roommates"][0]) == {"name", "bed", "college", "course", "study_year"}
        review = "/api/student/stays/" + sid + "/review"
        body = {"rating": 4, "comment": "Quiet rooms, helpful staff."}
        who = mate
        assert c.put(review, json=body).status_code == 404
        who = owner
        assert c.put(review, json=body).status_code == 403
        who = student
        for invalid in [{"comment": " "}, {"rating": 0}, {"rating": 6}, {"rating": True}]:
            assert c.put(review, json={**body, **invalid}).status_code == 422
        assert c.put(review, json=body).is_success
        assert get("/student/dashboard")["stay"]["review"]["comment"] == body["comment"]
        assert c.put(review, json={**body, "rating": 5}).is_success
        listing = get("/properties/" + pid)
        assert listing["rating"] == 5 and listing["reviews_count"] == 1
        assert set(listing["reviews"][0]) == {"rating", "comment", "updated_at"}
        assert "Updated Name" not in str(listing["reviews"])
