"""Run only with an isolated test DB. Uses actual auth, routes, transactions and worker decisions."""

import asyncio
import os
from datetime import datetime, timedelta, timezone
import httpx
import pytest


@pytest.mark.asyncio
@pytest.mark.skipif(os.getenv("RUN_MARKETPLACE_TESTS") != "yes", reason="Requires isolated PostgreSQL")
async def test_marketplace(monkeypatch):
    assert os.environ["APP_ENV"] == "test"
    monkeypatch.setenv("VERIFICATION_MODE", "provider")
    from server import app
    from lib.db import db
    from lib.util import today_iso
    from lib.verification import claim, finish, Verdict, CHECKS
    from models.nexus import new_id
    from routers import kyc

    monkeypatch.setattr(kyc, "put_object", lambda path, *args: {"path": path})
    await db.open()
    clients = []

    async def account(role):
        client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="https://test/api/")
        clients.append(client)
        resp = await client.post(
            "auth/register",
            json=dict(
                email=new_id() + "@example.org",
                role=role,
                password="Test-password-334",
                full_name="Test Person",
            ),
        )
        assert resp.status_code == 201, resp.text
        return client, resp.json()["profile"]["user_id"]

    async def approve():
        job = await claim()
        assert job
        result = Verdict(
            case_id=job["id"],
            outcome="pass",
            reference="synthetic",
            checks={k: True for k in CHECKS[job["kind"]]},
            expires_at=datetime.now(timezone.utc) + timedelta(days=30),
        )
        await finish(job, result)
        await finish(job, result)

    owner, uid = await account("owner")
    a, _ = await account("student")
    b, _ = await account("student")
    admin, aid = await account("owner")
    await db.users.update_one({"user_id": aid}, {"$set": {"role": "admin"}})

    async def file(purpose):
        r = await owner.post(
            "owner/files",
            data={"purpose": purpose},
            files={"file": ("sample.pdf", b"%PDF-test", "application/pdf")},
        )
        assert r.status_code == 200, r.text
        return r.json()["id"]

    docs = {k: await file("kyc_doc") for k in ["photo", "id_proof", "pan_card"]}
    assert (await a.get("files/" + docs["photo"])).status_code == 404
    assert (await a.get("public/images/" + docs["photo"])).status_code == 404
    body = dict(
        personal=dict(full_name="Example Owner", dob="1990-01-01", phone="9000000000"),
        address=dict(line1="Test road", city="Kolkata", state="West Bengal", pincode="700001"),
        business=dict(legal_name="Example"),
        identity=dict(id_type="passport", id_number="A1234567", pan_number="ABCDE1234F"),
        docs=docs,
    )
    assert (await owner.put("owner/kyc", json=body)).status_code == 200
    assert (await owner.post("owner/kyc/submit")).status_code == 422
    r = await owner.post("owner/kyc/submit?consent=true")
    assert r.status_code == 200, r.text
    assert (await admin.post("admin/kyc/" + uid + "/verify")).status_code == 409
    # Missing checks never publish, even when the gateway claims success.
    job = await claim()
    await finish(
        job,
        Verdict(
            case_id=job["id"],
            outcome="pass",
            reference="test",
            checks={},
            expires_at=datetime.now(timezone.utc) + timedelta(days=30),
        ),
    )
    assert (await owner.get("owner/kyc")).json()["status"] == "pending"
    await db.verifications.update_one({"id": job["id"]}, {"$set": {"status": "blocked"}})
    assert (await admin.post("admin/verifications/" + job["id"] + "/retry")).status_code == 200
    await approve()
    body = dict(
        name="Campus House",
        city="Kolkata",
        state="West Bengal",
        address="Test road",
        pincode="700001",
        lat=22.5,
        lng=88.3,
        contact_phone="9000000000",
        images=["/sample.png"],
        docs={k: await file("property_doc") for k in ["ownership_doc", "business_doc"]},
        room_configs=[dict(room_type="single", beds_per_room=1, rooms_count=1, price=6000)],
    )
    r = await owner.post("owner/properties?consent=true", json=body)
    assert r.status_code == 200, r.text
    pid = r.json()["id"]
    assert (await a.get("properties/" + pid)).status_code == 404
    await approve()
    assert (await a.get("properties/" + pid)).status_code == 200
    r = await owner.put(
        "owner/offers/" + pid,
        json=dict(enabled=True, deposit=5000, extras=1500, setup=500, terms="Meals included"),
    )
    assert r.status_code == 200, r.text
    room = next(r for r in (await a.get("reservations")).json()["rooms"] if r["property_id"] == pid)
    body = dict(room_id=room["room_id"], version=room["version"], arrival=today_iso(), key=new_id())
    results = await asyncio.gather(*(c.post("booking-holds", json=body) for c in [a, b]))
    assert sorted(x.status_code for x in results) == [200, 409]
    if results[0].status_code == 409:
        a, b = b, a
    rid = next(x.json()["id"] for x in results if x.status_code == 200)
    assert (await a.post("booking-holds", json=body)).json()["id"] == rid
    assert (await b.post("reservations/" + rid + "/cancel")).status_code == 404
    assert (await a.get("properties/" + pid)).json()["rooms"][0]["beds_left"] == 0
    assert (await a.post("booking-holds/" + rid + "/checkout", json={"accept": True})).status_code == 200
    cid = (await owner.get("conversations")).json()[0]["id"]
    url = "conversations/" + cid + "/messages"
    assert (await b.get(url)).status_code == 404
    assert (await owner.post(url, json={"text": "Welcome"})).status_code == 200
    assert (await a.get(url)).json()[-1]["text"] == "Welcome"
    for client in (a, owner, owner):
        r = await client.post("reservations/" + rid + "/arrival")
        assert r.status_code == 200, r.text
    stay = (await a.get("student/stay")).json()
    assert stay["rent_amount"] == 7500 and "docs" not in stay["property"]
    assert await db.payments.count_documents({"stay_id": stay["id"]}) == 3
    assert (await admin.get("reservations")).json()["role"] == "admin"
    assert (await a.post("admin/verifications/invalid/retry")).status_code == 403
    assert (await a.get("pdf/agreement/" + stay["id"])).content.startswith(b"%PDF")
    import time, json, hmac, hashlib

    secret = "whsec_test"
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", secret)
    invoice = await db.payments.find_one({"stay_id": stay["id"], "type": "rent"})
    session = new_id()
    await db.payment_transactions.insert_one(
        dict(
            session_id=session,
            kind="payment",
            ref_id=invoice["id"],
            user_id=stay["student_id"],
            currency="inr",
            amount=7500,
            demo=False,
            payment_status="pending",
        )
    )

    async def webhook(amount):
        payload = json.dumps(
            {
                "type": "checkout.session.completed",
                "data": {
                    "object": dict(
                        id=session,
                        payment_status="paid",
                        currency="inr",
                        amount_total=amount,
                        metadata={"user_id": stay["student_id"]},
                    )
                },
            }
        )
        timestamp = int(time.time())
        sig = hmac.new(secret.encode(), f"{timestamp}.{payload}".encode(), hashlib.sha256).hexdigest()
        return await a.post(
            "webhook/stripe", content=payload, headers={"stripe-signature": f"t={timestamp},v1={sig}"}
        )

    assert (await a.post("webhook/stripe", content=b"{}")).status_code == 400
    assert (await webhook(1)).status_code == 409
    assert (await webhook(750000)).status_code == 200
    assert (await webhook(750000)).status_code == 200
    assert (await db.payments.find_one({"id": invoice["id"]}))["status"] == "paid"
    assert (await owner.post("owner/payments/generate-rents")).json()["created"] == 0
    assert (await owner.post("owner/stays/" + stay["id"] + "/checkout")).status_code == 200
    assert (await a.get("properties/" + pid)).json()["rooms"][0]["beds_left"] == 1
    body.update(key=new_id())
    again = (await a.post("booking-holds", json=body)).json()
    await db.reservations.update_one({"id": again["id"]}, {"$set": {"expires": "2000-01-01"}})
    assert (
        await a.post("booking-holds/" + again["id"] + "/checkout", json={"accept": True})
    ).status_code == 409
    assert (await a.get("properties/" + pid)).json()["rooms"][0]["beds_left"] == 1
    for c in clients:
        await c.aclose()
