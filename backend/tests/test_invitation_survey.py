"""Exercise invitation transitions against a disposable PostgreSQL instance."""

import os
from uuid import uuid4

import pytest
from tests.admission_helpers import complete_admission
from fastapi.testclient import TestClient


@pytest.mark.skipif(not os.getenv("KYC_TEST_DATABASE_URL"), reason="Requires disposable PostgreSQL")
def test_survey_allocation(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", os.environ["KYC_TEST_DATABASE_URL"])
    monkeypatch.setenv("APP_ENV", "test")
    from server import app
    from lib.db import db
    from lib.authz import current_member
    from lib.util import today_iso

    pid = str(uuid4())
    owner, outsider, alice, bob, carol, mate1, mate2 = [
        dict(role="owner" if i < 2 else "student", user_id=str(uuid4()),
             full_name=f"Example {i}", email=f"{i}{pid}@example.org")
        for i in range(7)
    ]
    who = owner

    async def principal():
        return who

    async def seed():
        await db.users.insert_many([owner, outsider, alice, bob, carol, mate1, mate2])
        await db.properties.insert_one(dict(id=pid, owner_id=owner["user_id"], name="Home",
                                            city="Kolkata", status="active"))

    monkeypatch.setitem(app.dependency_overrides, current_member, principal)
    with TestClient(app) as c:
        c.portal.call(seed)

        def call(url, body=None, status=200):
            r = c.get("/api" + url) if body is None else c.post("/api" + url, json=body)
            assert r.status_code == status, r.text[:200]
            return r.json()

        base = "/owner/properties/" + pid
        survey = "/student/roommate-profile"
        answers = dict(sleep="early_bird", study="silent", food="veg", cleanliness="very_tidy", noise="quiet")
        opposite = dict(sleep="night_owl", study="group", food="non_veg", cleanliness="relaxed", noise="lively")
        group = dict(room_type="double", label="double", rent_amount=5000, beds_total=2)
        offer = dict(room_group=group, move_in=today_iso(), expected_rent=5000, expected_deposit=0)
        r1, r2 = [call(base + "/rooms", dict(room_number=n, room_type="double", rent_amount=5000))
                  for n in ("201", "202")]

        async def resident(r, student):
            await db.stays.insert_one(dict(id=str(uuid4()), property_id=pid, owner_id=owner["user_id"],
                room_id=r["id"], student_id=student["user_id"], student_name=student["full_name"],
                room_number=r["room_number"], bed=1, status="active", rent_amount=5000))
            await db.rooms.update_one({"id": r["id"]}, {"$inc": {"beds_occupied": 1}})

        for room, who, profile in [(r1, mate1, opposite), (r2, mate2, answers)]:
            c.portal.call(resident, room, who)
            assert c.put("/api" + survey, json=profile).is_success

        def invite(person, required=False):
            return call(base + "/invite", dict(**offer, email=person["email"], survey_required=required))["id"]

        def accept(bid, status=200):
            return call("/student/invitations/" + bid, dict(accept=True, share_profile=True), status)

        def left():
            return sum(item["beds_left"] for item in call("/properties/" + pid)["rooms"])

        who = owner
        a, b, d = invite(alice, True), invite(bob), invite(carol, True)
        assert left() == 2  # No unaccepted, unassigned offer blocks a bed.
        url = "/owner/bookings/" + a
        choice = dict(room_id=r2["id"], bed=2)
        call(url + "/options", status=409)
        call(url + "/approve", choice, 409)
        who = bob
        accept(a, 404)
        who = alice
        accept(a, 422)
        complete_admission(c)
        accept(a, 422)
        assert left() == 2
        assert c.put("/api" + survey, json=answers).is_success
        pending = accept(a)
        assert pending["status"] == "accepted" and not pending["survey_pending"]
        assert not pending.get("room_id") and not pending.get("bed") and left() == 1
        assert call("/student/stay") is None and not call("/student/payments")
        assert c.put("/api" + survey, json={"food": "veg"}).status_code == 422
        who = outsider
        call(url + "/options", status=404)
        who = owner
        call(url + "/approve", choice, 409)
        assert call(base)["pending_requests"] == 1
        rates = dict(name="double", original={room["id"]: [5000, 2] for room in (r1, r2)}, price=5500)
        change = dict(name="Home", city="Kolkata", category_edits=[rates])
        assert c.patch("/api" + base, json=change).status_code == 409
        assert call(base)["rooms"][0]["rent_amount"] == 5000
        who = bob
        complete_admission(c)
        assert not accept(b)["survey_pending"]
        assert left() == 0
        who = carol
        accept(d, 409)
        who = bob
        call("/student/invitations/" + b + "/withdraw", {})
        assert left() == 1
        who = alice
        for _ in range(2):
            assert c.put("/api" + survey, json=answers).is_success
        assert call("/student/bookings")[0]["survey_completed"]
        assert not any(a in n["link"] and not n["read"] for n in call("/notifications")["items"])
        who = owner
        alerts = call("/notifications")["items"]
        assert sum(n["title"] == "Review tenant documents" for n in alerts) == 2
        assert call(base)["pending_requests"] == 1
        assert call("/owner/dashboard")["pending_requests"] == 1
        choices = call(url + "/options")
        assert [opt["match"] for opt in choices] == [100, 0]
        assert choices[0]["beds"] == [2] and choices[0]["roommates"][0]["match"] == 100
        assert "early_bird" not in str(choices)
        call(url + "/approve", {}, 422)
        call(url + "/approve", dict(room_id=r2["id"], bed=1), 409)
        choice.update(reviewed=True, submitted_at=call(url + "/submission")["submitted_at"])
        call(url + "/approve", choice)
        call(url + "/approve", choice, 409)
        who = alice
        stay = call("/student/stay")
        assert stay["room_id"] == r2["id"] and stay["bed"] == 2
        assert len(call("/student/payments")) == 1
        # A completed survey counts, and withdrawing/cancelling releases capacity.
        who = carol
        complete_admission(c)
        assert c.put("/api" + survey, json=answers).is_success
        assert accept(d)["survey_completed"] and left() == 0
        who = owner
        call("/owner/bookings/" + d + "/reject", {})
        assert left() == 1
        b = invite(bob)
        who = bob
        accept(b)
        who = owner
        options = call("/owner/bookings/" + b + "/options")
        assert len(options) == 1 and options[0]["match"] is None
        reviewed = call("/owner/bookings/" + b + "/submission")["submitted_at"]
        call("/owner/bookings/" + b + "/approve", dict(room_id=r1["id"], bed=2,
                                                      reviewed=True, submitted_at=reviewed))
        assert left() == 0
