"""Instant inventory for owners who opt in. Amounts are whole INR, due at check-in."""

from datetime import date, datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from lib.authz import current_member, not_found, require_role
from lib.db import atomic, db
from lib.inventory import live, remaining, unlocked
from lib.notify import notify
from lib.util import now_iso, today_iso
from lib.verification import automatic, eligible, public_filter
from models.nexus import Booking, Payment, Stay, new_id
from routers.bookings import _ensure_conversation, _create_first_rent

router = APIRouter()


class Offer(BaseModel):
    enabled: bool
    deposit: int = Field(ge=0, le=1000000)
    extras: int = Field(ge=0, le=100000)
    setup: int = Field(ge=0, le=100000)
    terms: str = Field(min_length=8, max_length=1200)


class Hold(BaseModel):
    room_id: str
    version: str
    arrival: date
    key: str = Field(min_length=8, max_length=80)


class Accept(BaseModel):
    accept: bool


@router.put("/owner/offers/{pid}")
@atomic
async def offer(pid: str, body: Offer, user: dict = Depends(require_role("owner"))):
    p = await db.properties.find_one({"id": pid, "owner_id": user["user_id"]})
    if not eligible(p):
        raise HTTPException(409, "Only active listings can offer instant beds")
    await unlocked(property_id=pid)
    data = dict(**body.model_dump(), version=new_id(), accepted_at=now_iso())
    await db.properties.update_one({"id": pid}, {"$set": {"offer": data}})
    return data


async def catalog():
    properties = await db.properties.find({**public_filter(), "offer.enabled": True}).to_list(500)
    by_id = {p["id"]: p for p in properties}
    rooms = await db.rooms.find(
        {"property_id": {"$in": list(by_id)}, "status": "active", "rent_amount": {"$gt": 0}}
    ).to_list(2000)
    await remaining(rooms)
    return [
        dict(
            room_id=r["id"],
            number=r["room_number"],
            room_type=r["room_type"],
            property_id=p["id"],
            name=p["name"],
            city=p["city"],
            free=r["beds_left"],
            rent=r["rent_amount"],
            verified=p.get("verified_until"),
            **p["offer"],
        )
        for r in rooms
        if (p := by_id.get(r["property_id"]))
    ]


@router.get("/reservations")
async def workspace(user: dict = Depends(current_member)):
    uid, role = user["user_id"], user["role"]
    scope = {"student_id": uid} if role == "student" else {"owner_id": uid} if role == "owner" else {}
    rows = await db.reservations.find(scope).sort("created_at", -1).to_list(300)
    for row in rows:
        if row["status"] == "held" and row["expires"] <= now_iso():
            row["status"] = "expired"
    cases, properties, rooms = [], [], []
    if role == "student":
        rooms = await catalog()
    else:
        cases = (
            await db.verifications.find(
                scope,
                {
                    "id": 1,
                    "kind": 1,
                    "status": 1,
                    "attempts": 1,
                    "created_at": 1,
                    "reason": 1,
                    "expires": 1,
                    "subject": 1,
                },
            )
            .sort("created_at", -1)
            .to_list(200)
        )
        properties = await db.properties.find(
            scope, {"id": 1, "name": 1, "status": 1, "offer": 1, "verified_until": 1, "case_id": 1}
        ).to_list(500)
        for p in properties:
            p["eligible"] = eligible(p)
    refunds = (
        await db.payment_transactions.find(
            {"status": "refund_required"}, {"ref_id": 1, "session_id": 1, "amount": 1}
        ).to_list(200)
        if role == "admin"
        else []
    )
    return dict(
        refunds=refunds,
        role=role,
        today=today_iso(),
        mode="provider" if automatic() else "manual",
        reservations=rows,
        cases=cases,
        properties=properties,
        rooms=rooms,
    )


@router.post("/booking-holds")
@atomic
async def hold(body: Hold, user: dict = Depends(require_role("student"))):
    uid = user["user_id"]
    previous = await db.reservations.find_one({"student_id": uid, "key": body.key})
    if previous:
        if any(previous[k] != v for k, v in body.model_dump(mode="json").items()):
            raise HTTPException(409, "Retry with the same reservation details")
        return previous
    today = date.fromisoformat(today_iso())
    if not today <= body.arrival <= today + timedelta(days=60):
        raise HTTPException(422, "Choose a move-in date within 60 days")
    await unlocked(student_id=uid)
    if await db.stays.find_one({"student_id": uid, "status": {"$in": ["active", "notice_given"]}}):
        raise HTTPException(409, "Check out of your current stay first")
    room = await db.rooms.find_one({"id": body.room_id, "status": "active"})
    if not room or room["rent_amount"] <= 0:
        raise not_found()
    p = await db.properties.find_one({"id": room["property_id"]})
    terms = (p or {}).get("offer", {})
    await remaining([room])
    if (
        not eligible(p)
        or not terms.get("enabled")
        or terms["version"] != body.version
        or not room["beds_left"]
    ):
        raise HTTPException(409, "The offer changed or sold out. Refresh available rooms.")
    row = dict(
        **body.model_dump(mode="json"),
        id=new_id(),
        property_id=p["id"],
        name=p["name"],
        number=room["room_number"],
        owner_id=p["owner_id"],
        student_id=uid,
        student=user.get("full_name") or "Student",
        status="held",
        created_at=now_iso(),
        expires=(datetime.now(timezone.utc) + timedelta(minutes=10)).isoformat(),
        quote=terms,
        rent=room["rent_amount"],
    )
    await db.reservations.insert_one(row)
    return row


@router.post("/booking-holds/{rid}/checkout")
@atomic
async def confirm(rid: str, body: Accept, user: dict = Depends(require_role("student"))):
    row = await db.reservations.find_one({"id": rid, "student_id": user["user_id"]})
    if not row:
        raise not_found()
    if row["status"] == "reserved":
        return row
    p = await db.properties.find_one({"id": row["property_id"]})
    if not body.accept or row["status"] != "held" or row["expires"] <= now_iso() or not eligible(p):
        raise HTTPException(409, "Hold expired, terms unaccepted or listing unavailable")
    row.update(status="reserved", accepted_at=now_iso())
    await db.reservations.update_one({"id": rid}, {"$set": row})
    request = Booking(
        property_id=p["id"],
        owner_id=p["owner_id"],
        student_id=user["user_id"],
        message=f"Reservation confirmed for room {row['number']} on {row['arrival']}",
    )
    await _ensure_conversation(user, p, request)
    await notify(p["owner_id"], "New reservation", request.message, "/owner/reservations")
    return row


@router.post("/reservations/{rid}/cancel")
@atomic
async def cancel(rid: str, user: dict = Depends(current_member)):
    row = await db.reservations.find_one({"id": rid})
    if not row or user["user_id"] not in (row["student_id"], row["owner_id"]) and user["role"] != "admin":
        raise not_found()
    if row["status"] == "cancelled":
        return {"ok": True}
    if row["status"] not in ("reserved", "held"):
        raise HTTPException(409, "This reservation is closed")
    await db.reservations.update_one(
        {"id": rid},
        {"$set": {"status": "cancelled", "cancelled_by": user["user_id"], "cancelled_at": now_iso()}},
    )
    for role in ("owner", "student"):
        await notify(row[role + "_id"], "Reservation cancelled", row["name"], "/" + role + "/reservations")
    return {"ok": True}


@router.post("/reservations/{rid}/arrival")
@atomic
async def arrive(rid: str, user: dict = Depends(current_member)):
    row = await db.reservations.find_one({"id": rid})
    role = user["role"]
    if role not in ("student", "owner") or not row or row[role + "_id"] != user["user_id"]:
        raise not_found()
    if row["status"] == "checked_in":
        return row
    if row["status"] != "reserved" or row["arrival"] > today_iso():
        raise HTTPException(409, "Check-in is only available from your move-in date")
    row[role + "_arrival"] = now_iso()
    if row.get("student_arrival") and row.get("owner_arrival"):
        room = await db.rooms.find_one({"id": row["room_id"], "status": "active"})
        p = await db.properties.find_one({"id": row["property_id"]})
        if not eligible(p) or not room or room["beds_occupied"] >= room["beds_total"]:
            raise HTTPException(409, "Room is unavailable. Please contact support.")
        quote = row["quote"]
        stay = Stay(
            student_id=row["student_id"],
            student_name=row["student"],
            owner_id=row["owner_id"],
            property_id=p["id"],
            property_name=p["name"],
            room_id=room["id"],
            room_number=row["number"],
            room_type=room["room_type"],
            floor=room["floor"],
            rent_amount=row["rent"] + quote["extras"],
            deposit_amount=quote["deposit"],
            check_in=today_iso(),
            created_at=now_iso(),
        )
        await db.stays.insert_one(
            dict(
                **stay.model_dump(), reservation_id=rid, accepted_terms=quote, accepted_at=row["accepted_at"]
            )
        )
        await db.rooms.update_one({"id": room["id"]}, {"$inc": {"beds_occupied": 1}})
        await _create_first_rent(stay)
        for field, kind, label in [
            ("deposit", "deposit", "Refundable deposit"),
            ("setup", "other", "One-time setup"),
        ]:
            if quote[field]:
                bill = Payment(
                    student_id=stay.student_id,
                    student_name=stay.student_name,
                    owner_id=stay.owner_id,
                    property_id=p["id"],
                    property_name=p["name"],
                    stay_id=stay.id,
                    type=kind,
                    description=label,
                    amount=quote[field],
                    due_date=today_iso(),
                    created_at=now_iso(),
                )
                await db.payments.insert_one(bill.model_dump())
        row.update(status="checked_in", stay_id=stay.id)
    await db.reservations.update_one({"id": rid}, {"$set": row})
    return row


@router.post("/admin/verifications/{cid}/retry")
@atomic
async def retry(cid: str, user: dict = Depends(require_role("admin"))):
    res = await db.verifications.update_one(
        {"id": cid, "status": "blocked"},
        {"$set": {"status": "queued", "attempts": 0, "due": now_iso(), "retried_by": user["user_id"]}},
    )
    if not res.matched_count:
        raise HTTPException(409, "Only blocked cases can be retried")
    return {"ok": True}


@router.get("/registration/requirements")
async def requirements():
    from lib.verification import CHECKS
    import os

    return {
        "mode": "provider" if automatic() else "manual",
        "checks": CHECKS,
        "configured": not automatic()
        or bool(os.getenv("VERIFICATION_URL", "").startswith("https://") and os.getenv("VERIFICATION_TOKEN")),
    }


@router.post("/owner/verification/renew")
@atomic
async def reset_legacy(user: dict = Depends(require_role("owner"))):
    uid = user["user_id"]
    old = await db.owner_kyc.find_one({"owner_id": uid})
    if not automatic() or not old or old.get("case_id") or old["status"] not in ("verified", "pending"):
        raise HTTPException(409, "No legacy verification to renew")
    await db.owner_kyc.update_one({"owner_id": uid}, {"$set": {"status": "draft"}})
    await db.users.update_one({"user_id": uid}, {"$set": {"kyc_status": "draft"}})
    return {"ok": True}
