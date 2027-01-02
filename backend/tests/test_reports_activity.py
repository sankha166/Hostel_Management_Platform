"""Exercise private maintenance photos and timeline scopes on a disposable database."""

import io
import os
from datetime import timedelta
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from PIL import Image


@pytest.fixture
def portal(monkeypatch):
    if not os.getenv("KYC_TEST_DATABASE_URL"):
        pytest.skip("Requires disposable PostgreSQL")
    monkeypatch.setenv("DATABASE_URL", os.environ["KYC_TEST_DATABASE_URL"])
    monkeypatch.setenv("APP_ENV", "test")
    monkeypatch.setenv("APP_TZ", "Asia/Kolkata")
    from server import app
    from lib.authz import current_member
    from lib.db import db
    from lib.util import today_iso

    people = {
        name: dict(role=role, user_id=str(uuid4()), full_name=name, email=f"{uuid4()}@example.net")
        for name, role in (
            ("owner", "owner"),
            ("other", "owner"),
            ("reporter", "student"),
            ("roommate", "student"),
            ("visitor", "student"),
            ("admin", "admin"),
        )
    }
    pid = str(uuid4())
    scope = dict(property_id=pid, owner_id=people["owner"]["user_id"])
    who = people["reporter"]

    async def principal():
        return who

    def switch(name):
        nonlocal who
        who = people[name]

    async def seed():
        await db.users.insert_many(list(people.values()))
        await db.properties.insert_one(
            dict(id=pid, name="Hostel", owner_id=scope["owner_id"], status="active")
        )
        for name in ("reporter", "roommate"):
            await db.stays.insert_one(
                dict(
                    id=str(uuid4()),
                    **scope,
                    student_id=people[name]["user_id"],
                    status="active",
                    check_in=today_iso(),
                    property_name="Hostel",
                )
            )

    monkeypatch.setitem(app.dependency_overrides, current_member, principal)
    with TestClient(app) as client:
        client.portal.call(seed)
        yield client, switch, people, scope


def photo(fmt="PNG"):
    out = io.BytesIO()
    Image.new("RGB", (64, 48), "orange").save(out, fmt)
    return out.getvalue()


def test_photos_are_private_and_bound_to_one_report(portal, monkeypatch):
    from lib.db import db

    c, switch, people, scope = portal
    reports = "/api/student/complaints"
    photos = "/api/complaints/photos/"

    def upload(data):
        return c.post(reports + "/photos", files={"file": ("issue.png", data, "image/png")})

    assert c.get("/api/health").json()["report_photos"] == "postgres-v1"
    switch("visitor")
    assert upload(photo()).status_code == 409
    switch("owner")
    assert upload(photo()).status_code == 403
    switch("reporter")
    assert upload(b"%PDF-1.4").status_code == 415
    assert upload(photo()[:16]).status_code == 422
    assert upload(b"x" * (5 * 1024**2 + 1)).status_code == 413
    discard = reports + "/photos/"
    draft = upload(photo()).json()["id"]
    switch("roommate")
    assert c.delete(discard + draft).status_code == 404
    switch("reporter")
    assert c.delete(discard + draft).status_code == 204
    assert c.get(photos + draft).status_code == 404
    assert c.portal.call(db.read_owner_file, draft) is None
    ids = []
    for fmt in ("PNG", "JPEG", "WEBP"):
        response = upload(photo(fmt))
        assert response.status_code == 200, response.text
        fid = response.json()["id"]
        ids.append(fid)
        record = c.portal.call(db.files.find_one, {"id": fid})
        assert record["storage_backend"] == "postgres"
        assert record["property_id"] == scope["property_id"]
        preview = c.get(photos + fid)
        assert preview.headers["cache-control"] == "private, no-store"
        assert Image.open(io.BytesIO(preview.content)).size == (64, 48)
        assert c.get("/api/files/" + fid).status_code == 404
    body = {"title": "Leaking tap", "photo_ids": ids}
    switch("owner")
    assert c.get(photos + fid).status_code == 404
    switch("roommate")
    assert c.post(reports, json=body).status_code == 422
    assert c.get(photos + fid).status_code == 404
    switch("reporter")
    wrong = str(uuid4())
    c.portal.call(
        db.files.insert_one,
        dict(
            id=wrong,
            purpose="kyc_doc",
            is_deleted=False,
            uploader_id=people["reporter"]["user_id"],
            complaint_id=None,
        ),
    )
    assert c.get(photos + wrong).status_code == 404
    assert c.post(reports, json={**body, "photo_ids": [wrong]}).status_code == 422
    report = c.post(reports, json=body)
    assert report.status_code == 200, report.text
    assert report.json()["photo_ids"] == ids
    assert c.delete(discard + fid).status_code == 404
    assert c.post(reports, json=body).status_code == 422
    for name in ("owner", "admin", "reporter"):
        switch(name)
        assert c.get(photos + fid).content == preview.content
    for name in ("roommate", "other"):
        switch(name)
        assert c.get(photos + fid).status_code == 404

    # A locator without local bytes must never be fetched from the network.
    switch("reporter")
    legacy = str(uuid4())
    c.portal.call(
        db.files.insert_one,
        dict(
            id=legacy,
            storage_path="old/photo.png",
            is_deleted=False,
            uploader_id=people["reporter"]["user_id"],
            complaint_id=None,
            content_type="image/png",
        ),
    )
    assert c.get(photos + legacy).status_code == 404

    async def offline(*args):
        raise OSError("storage failure")

    monkeypatch.setattr(db, "store_owner_file", offline)
    assert upload(photo()).status_code == 503
    assert c.post(reports, json={"title": "Broken switch"}).status_code == 200


def test_dashboard_activity_boundaries_and_roles(portal):
    from lib.db import db
    from lib.util import today

    c, switch, people, scope = portal
    end = today()

    def day(ago):
        return (end - timedelta(days=ago)).isoformat()

    async def seed():
        for kind, name, amount, ago, status in [
            ("rent", "reporter", 123.45, 0, "paid"),
            ("water", "reporter", 12, 0, "paid"),
            ("rent", "reporter", 50, 0, "pending"),
            ("deposit", "roommate", 500, 0, "paid"),
            ("rent", "reporter", 10, 269, "paid"),
            ("rent", "reporter", 5, 270, "paid"),
            ("rent", "reporter", 5, -1, "paid"),
        ]:
            await db.payments.insert_one(
                dict(
                    id=str(uuid4()),
                    **scope,
                    type=kind,
                    amount=amount,
                    paid_date=day(ago),
                    status=status,
                    student_id=people[name]["user_id"],
                )
            )
        await db.bookings.insert_one(dict(id=str(uuid4()), **scope, created_at=day(1) + "T20:30:00Z"))
        await db.complaints.insert_one(
            dict(
                id=str(uuid4()),
                **scope,
                student_id=people["reporter"]["user_id"],
                created_at=day(1) + "T19:30:00Z",
            )
        )

    c.portal.call(seed)
    url = "/api/dashboard/activity"
    scoped = url + "?property_id=" + scope["property_id"]
    assert c.get(scoped).status_code == 404
    days = c.get(url).json()["days"]
    assert len(days) == 270
    assert days[0]["date"] == day(269)
    assert sum(d["rent"] for d in days) == 13345
    assert days[-1] == dict(
        date=day(0), rent=12345, bills=1200, deposits=0, payments=2, checkins=0, bookings=0, reports=1
    )
    switch("roommate")
    assert c.get(url).json()["days"][-1]["reports"] == 0
    switch("other")
    assert c.get(scoped).status_code == 404
    assert not any(d["payments"] for d in c.get(url).json()["days"])
    for name in ("owner", "admin"):
        switch(name)
        row = c.get(scoped).json()["days"][-1]
        assert row == dict(
            date=day(0),
            rent=12345,
            bills=1200,
            deposits=50000,
            payments=3,
            checkins=2,
            bookings=1,
            reports=1,
        )


def test_admin_queues_and_platform_totals(portal):
    from lib.db import db
    from lib.util import today_iso

    client, switch, people, scope = portal
    root = "/api/admin/records/"
    for role in ("owner", "reporter"):
        switch(role)
        for url in (root + "users", "/api/admin/stats", "/api/admin/kyc/owner"):
            assert client.get(url).status_code == 403
    switch("admin")
    assert client.get(root + "files").status_code == 404
    assert client.get(root + "payments?size=500").status_code == 422
    before = client.get("/api/admin/stats").json()
    marker = str(uuid4())

    async def seed():
        for name, state in (("bookings", "new"), ("complaints", "open")):
            await db[name].insert_many(
                [
                    dict(
                        id=str(uuid4()),
                        **scope,
                        status=state,
                        student_name=marker,
                        created_at=today_iso(),
                    )
                    for _ in range(203)
                ]
            )
        for status, due in (
            ("paid", today_iso()),
            ("pending", "2020-01-01"),
            ("pending", today_iso()),
        ):
            await db.payments.insert_one(
                dict(
                    id=str(uuid4()),
                    **scope,
                    student_name=marker,
                    due_date=due,
                    status=status,
                    amount=104.25,
                    paid_date=today_iso() if status == "paid" else None,
                    signature="private",
                )
            )
        await db.owner_kyc.insert_one(
            dict(
                owner_id=marker,
                status="rejected",
                personal={"full_name": "private-draft-" + marker},
                review_snapshot={"personal": {"full_name": "submitted-" + marker}},
                docs={"photo": "private"},
            )
        )
        await db.owner_kyc.insert_one(dict(owner_id="draft-" + marker, status="draft"))

    client.portal.call(seed)
    after = client.get("/api/admin/stats").json()
    for name in ("bookings", "complaints"):
        assert after[name]["total"] == before[name]["total"] + 203
        first = client.get(root + name, params={"q": marker}).json()
        last = client.get(root + name, params={"q": marker, "page": 17}).json()
        assert first["total"] == last["total"] == 203
        assert len(first["items"]) == 12 and len(last["items"]) == 11
        assert not {r["id"] for r in first["items"]} & {r["id"] for r in last["items"]}
    assert after["collected_total"] == pytest.approx(before["collected_total"] + 104.25)
    assert after["overdue_payments"] == before["overdue_payments"] + 1
    payments = client.get(
        root + "payments", params={"q": marker, "status": "overdue"}
    ).json()
    assert payments["counts"] == {"overdue": 1, "paid": 1, "pending": 1}
    assert payments["total"] == 1 and "signature" not in payments["items"][0]
    applications = client.get(root + "verifications", params={"q": marker}).json()
    assert applications["total"] == 1
    assert applications["items"][0]["full_name"] == "submitted-" + marker
    assert "private" not in str(applications)
    assert client.get("/api/admin/kyc/draft-" + marker).status_code == 404
    assert (
        client.get(
            root + "verifications", params={"q": "private-draft-" + marker}
        ).json()["total"]
        == 0
    )
    for who, code in (("admin", 409), ("visitor", 200)):
        account = people[who]["user_id"]
        assert (
            client.patch(
                f"/api/admin/users/{account}/role", json={"role": "owner"}
            ).status_code
            == code
        )


def test_role_changes_sign_out_only_the_target(portal):
    from lib.db import db

    client, switch, people, _ = portal
    switch("admin")
    tokens = {who: str(uuid4()) for who in ("visitor", "admin")}

    async def sessions():
        async with db.connection() as conn:
            for who, token in tokens.items():
                await conn.execute(
                    "INSERT INTO rn_sessions (token_hash, user_id, expires_at) VALUES (%s,%s,now()+interval '1 hour')",
                    (token, people[who]["user_id"]),
                )

    client.portal.call(sessions)
    path = "/api/admin/users/" + people["visitor"]["user_id"] + "/role"
    assert client.patch(path, json={"role": "student"}).is_success
    assert client.portal.call(db.session_member, tokens["visitor"])
    assert client.patch(path, json={"role": "owner"}).is_success
    assert not client.portal.call(db.session_member, tokens["visitor"])
    assert client.portal.call(db.session_member, tokens["admin"])
