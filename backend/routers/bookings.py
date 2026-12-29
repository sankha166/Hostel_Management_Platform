"""Booking threads, admission offers, paid bed holds and final allocation."""

from routers.admission import submit_profile
from routers.messages import booking_event
from routers.roommates import score, completed_profile
from fastapi import APIRouter, Depends, HTTPException

from lib.authz import current_member, not_found, owner_member
from lib.db import db
from lib.inventory import (
    bed_map, quote, category, reserved, group_for, group_key, floating_holds, RESERVATIONS, OPEN_BOOKINGS,
)
from collections import Counter
from typing import Literal
from lib.notify import notify
from routers.properties import _own_property
from pydantic import BaseModel, Field, EmailStr
from datetime import date
from lib.util import now_iso, today_iso
from models.nexus import Booking, BookingIn, Stay

router = APIRouter()


@router.post("/bookings", response_model=Booking)
async def create_booking(body: BookingIn, member: dict = Depends(current_member)):
    async with db.atomic(body.property_id):
        return await _request(body, member)


async def _request(body, member):
    if member["role"] != "student":
        raise HTTPException(status_code=403, detail="Students only — sign in with a student account")
    p = await db.properties.find_one(
        {"id": body.property_id, "status": "active", "listed": {"$ne": False}}, {"_id": 0}
    )
    if not p:
        raise not_found()
    room = None
    if body.category:
        holds = await reserved([p["id"]])
        options = await db.rooms.find({"property_id": p["id"], "status": "active"}).to_list(None)
        room = min(
            (
                r
                for r in options
                if category(r) == body.category and r["beds_occupied"] + holds[r["id"]] < r["beds_total"]
            ),
            key=lambda x: (quote(p, x)["rent_amount"], x["room_number"]),
            default=None,
        )
        if not room:
            raise HTTPException(409, "This room type is no longer available")
        terms = quote(p, room)
        if body.expected_rent != terms["rent_amount"] or body.expected_deposit != terms["deposit_amount"]:
            raise HTTPException(409, "Pricing changed. Refresh to review the latest quote.")
    elif body.room_id:
        room = await db.rooms.find_one({"id": body.room_id, "property_id": body.property_id}, {"_id": 0})
        if not room or room["status"] != "active":
            raise not_found()
        if room.get("beds_occupied", 0) + (await reserved([p["id"]]))[room["id"]] >= room.get(
            "beds_total", 0
        ):
            raise HTTPException(status_code=409, detail="That room just filled up — pick another")
    existing = await db.bookings.find_one(
        {
            "student_id": member["user_id"],
            "property_id": body.property_id,
            "status": {"$in": OPEN_BOOKINGS},
        }
    )
    if existing:
        raise HTTPException(status_code=409, detail="You already have a pending request for this property")
    booking = Booking(
        property_id=body.property_id,
        property_name=p.get("name", ""),
        owner_id=p.get("owner_id", ""),
        student_id=member["user_id"],
        student_name=member.get("full_name") or "Student",
        student_email=member.get("email", ""),
        room_id=room["id"] if room else None,
        room_number=(room or {}).get("room_number", ""),
        room_type_pref=(room or {}).get("room_type", ""),
        message=body.message,
        move_in_date=body.move_in_date or today_iso(),
        created_at=now_iso(),
    )
    if await db.stays.find_one({"student_id": member["user_id"], "status": {"$ne": "checked_out"}}):
        raise HTTPException(409, "Complete checkout before requesting another stay.")
    if body.move_in_date:
        try:
            date.fromisoformat(body.move_in_date)
        except ValueError:
            raise HTTPException(422, "Enter a valid move-in date.")
    if not room:
        raise HTTPException(422, "Select a room type.")
    if booking.move_in_date < today_iso():
        raise HTTPException(422, "Choose today or a future check-in date.")
    terms = quote(p, room)
    if body.priority and (not body.category or not terms["deposit_amount"]):
        raise HTTPException(422, "Choose a category with a security deposit")
    record = {
        **booking.model_dump(),
        "house_rules": p.get("rules", {}).get("house_rules", []),
        "quote": terms,
        "priority": body.priority,
    }
    await db.bookings.insert_one(record)
    text = "Deposit request" if body.priority else "Booking request"
    text += " · " + category(room) + " · " + booking.move_in_date
    if body.message.strip():
        text += "\n" + body.message.strip()
    record["conversation_id"] = await booking_event(record, text, student=True)
    if p.get("rules", {}).get("quick"):
        if body.priority:
            return await hold_deposit(p, record)
        if not terms["deposit_amount"]:
            await _allocate(record, p, Allocation())
            record["status"] = "approved"
            return record
    await notify(
        booking.owner_id,
        "New booking request",
        booking.student_name + " · " + booking.property_name,
        f"/owner/properties/{p['id']}?tab=requests",
    )
    return record


@router.get("/student/bookings")
async def my_bookings(member: dict = Depends(current_member)):
    if member["role"] == "admin":
        q = {}
    else:
        q = {"student_id": member["user_id"]}
    docs = await db.bookings.find(q, {"_id": 0}).sort("created_at", -1).to_list(None)
    return docs


@router.get("/owner/bookings")
async def owner_bookings(property_id: str | None = None, member: dict = Depends(owner_member)):
    q = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    if property_id:
        q["property_id"] = property_id
    docs = await db.bookings.find(q, {"_id": 0}).sort("created_at", -1).to_list(None if property_id else 200)
    from lib.inventory import attach_students

    await attach_students(docs, True)
    for row in docs:
        row["business_date"] = today_iso()
        if row.get("source") == "owner" and row["status"] in ("invited", "rejected"):
            row.pop("phone", None)
            row.pop("avatar_url", None)
    if property_id:
        return docs
    ids = list({b["property_id"] for b in docs})
    places = await db.properties.find({"id": {"$in": ids}}, {"city": 1}).to_list(None) if ids else []
    cities = {place["id"]: place.get("city", "") for place in places}
    return [{**b, "property_city": cities.get(b["property_id"], "")} for b in docs]


class Allocation(BaseModel):
    room_id: str = ""
    bed: int | None = Field(default=None, ge=1, le=8)
    check_in: date | None = None
    reviewed: bool = False
    submitted_at: str = ""


async def owned_booking(bid, member):
    b = await db.bookings.find_one({"id": bid})
    if not b or (member["role"] != "admin" and b["owner_id"] != member["user_id"]):
        raise not_found()
    return b


async def vacancies(pid, exclude=None):
    """Return every physically free bed and the uncommitted slots in each price group."""
    rooms = await db.rooms.find({"property_id": pid, "status": "active"}).sort("room_number", 1).to_list(None)
    stays = await db.stays.find({"property_id": pid, "status": {"$ne": "checked_out"}},
                                {"student_id": 1, "student_name": 1, "room_id": 1, "status": 1, "bed": 1}).to_list(None)
    query = {"property_id": pid, "status": {"$in": RESERVATIONS}}
    if exclude:
        query["id"] = {"$ne": exclude}
    pending = await db.bookings.find(query, {
        "property_id": 1, "status": 1, "room_group": 1, "room_id": 1, "bed": 1,
    }).to_list(None)
    slots = Counter()
    free = {}
    for room in rooms:
        rid = room["id"]
        used = bed_map(room, stays)
        used.update({b["bed"]: "held" for b in pending if b.get("room_id") == rid and b.get("bed")})
        free[rid] = [n for n in range(1, room["beds_total"] + 1) if n not in used]
        slots[group_key(pid, group_for(room))] += len(free[rid])
    slots.subtract(floating_holds(pending))
    return rooms, stays, free, slots


async def available_options(b, p, *, compare=True):
    pid = p["id"]
    rooms, stays, free, slots = await vacancies(pid, b["id"])
    requested = next((r for r in rooms if r["id"] == b.get("room_id")), None)
    group = b.get("room_group") or (group_for(requested) if requested else None)
    if not group or slots[group_key(pid, group)] < 1:
        return []
    candidates = [r for r in rooms if group_for(r) == group and free[r["id"]]]
    if not compare:
        return candidates
    room_ids = {r["id"] for r in candidates}
    residents = [s for s in stays if s.get("room_id") in room_ids]
    ids = [s["student_id"] for s in residents] + [b["student_id"]]
    profiles = {r["student_id"]: r for r in await db.roommate_profiles.find(
        {"student_id": {"$in": ids}}).to_list(None) if completed_profile(r)}
    mine = profiles.get(b["student_id"])
    result = []
    for room in candidates:
        matches = []
        for s in residents:
            if s.get("room_id") == room["id"]:
                other = profiles.get(s["student_id"])
                matches.append({
                    "name": s.get("student_name", "Resident"), "bed": s.get("bed"),
                    "match": score(mine, other) if mine and other else None,
                })
        ratings = [m["match"] for m in matches if m["match"] is not None]
        result.append(dict(
            room_id=room["id"], room_number=room["room_number"], floor=room.get("floor", 1),
            beds=free[room["id"]], roommates=matches, quiz=bool(mine),
            match=round(sum(ratings) / len(ratings)) if ratings else None,
        ))
    return sorted(result, key=lambda r: (-(r["match"] if r["match"] is not None else -1),
                                         r["room_id"] != b.get("room_id")))


@router.get("/owner/bookings/{bid}/options")
async def options(bid: str, member: dict = Depends(owner_member)):
    b = await owned_booking(bid, member)
    if b["status"] == "invited" and b.get("source") == "owner":
        raise HTTPException(409, "Wait for the student to accept before matching.")
    if b["status"] not in OPEN_BOOKINGS:
        raise HTTPException(409, "This request is already closed.")
    return await available_options(b, await _own_property(member, b["property_id"]))


async def select_bed(b, p, choice):
    opts = await available_options(b, p)
    preferred = choice.room_id or (b.get("room_id") if b.get("bed") else None)
    opt = next((o for o in opts if not preferred or o["room_id"] == preferred), None)
    if not opt:
        raise HTTPException(409, "No available room for this quote. Refresh the request.")
    bed = choice.bed or (b.get("bed") if b.get("room_id") == opt["room_id"] else None) or opt["beds"][0]
    if bed not in opt["beds"]:
        raise HTTPException(409, "Bed unavailable. Refresh and choose another.")
    start = choice.check_in.isoformat() if choice.check_in else max(b.get("move_in_date") or "", today_iso())
    if start < today_iso():
        raise HTTPException(422, "Choose today or a future check-in date.")
    return {"room_id": opt["room_id"], "room_number": opt["room_number"], "bed": bed, "move_in_date": start}


@router.post("/owner/bookings/{booking_id}/approve")
async def approve_booking(
    booking_id: str, body: Allocation | None = None, member: dict = Depends(owner_member)
):
    initial = await owned_booking(booking_id, member)
    async with db.atomic(initial["property_id"]):
        b = await owned_booking(booking_id, member)
        if b["status"] not in ("new", "accepted", "holding"):
            raise HTTPException(409, "Request already decided")
        p = await _own_property(member, b["property_id"])
        choice = body or Allocation()
        if p["status"] != "active":
            raise HTTPException(409, "Property must be active")
        if b.get("source") == "owner":
            if b["status"] not in ("accepted", "holding") or not b.get("accepted_at"):
                raise HTTPException(409, "Wait for the student to accept the invitation.")
            if b.get("survey_required") and not completed_profile(
                await db.roommate_profiles.find_one({"student_id": b["student_id"]})
            ):
                raise HTTPException(409, "The student must complete the compatibility survey before allocation.")
            if b.get("room_group") and (not choice.room_id or not choice.bed):
                raise HTTPException(422, "Choose a vacant room and bed.")
        if b["status"] in ("accepted", "holding"):
            prepaid = None
            if b["status"] == "holding":
                pay = await db.payments.find_one({"id": b["payment_id"], "booking_id": b["id"], "status": "paid"})
                if not pay:
                    raise HTTPException(409, "Verify the deposit before allocating a room")
                prepaid = pay["id"]
            return await _allocate(b, p, choice, prepaid=prepaid)
        if not b.get("room_id"):
            raise HTTPException(409, "Ask the student to choose a room type or send a specific invitation.")
        if (b.get("quote") or {}).get("deposit_amount"):
            placement = await select_bed(b, p, choice)
            result = await db.bookings.update_one(
                {"id": booking_id, "status": "new"}, {"$set": {**placement, "status": "invited"}}
            )
            if not result.modified_count:
                raise HTTPException(409, "This request has already been resolved.")
            await booking_event(
                b,
                "Request accepted. Review the offer in My Stay and submit your profile to pay the security deposit.",
            )
            await notify(
                b["student_id"],
                "Request accepted",
                b["property_name"] + " · Review your deposit offer",
                "/student/stay",
            )
            return {"status": "invited"}
        return await _allocate(b, p, choice)


async def _allocate(b, p, choice, prepaid=None):
    booking_id = b["id"]
    if b["status"] not in (("holding",) if prepaid else ("new", "accepted")):
        raise HTTPException(409, "Request already decided")
    if p.get("status") != "active":
        raise HTTPException(409, "Property must be active")
    b = {**b, **await select_bed(b, p, choice)}
    room = await db.rooms.find_one({"id": b["room_id"], "property_id": p["id"]})
    bed = b["bed"]
    student = await db.users.find_one({"user_id": b["student_id"], "role": "student"})
    if not student:
        raise not_found()
    invitation = b["status"] == "accepted" and b.get("source") == "owner"
    if prepaid or invitation:
        snapshot = await db.booking_submissions.find_one({"id": booking_id})
        if not choice.reviewed or not snapshot or snapshot["submitted_at"] != choice.submitted_at:
            raise HTTPException(409, "Review the latest student profile and supporting documents first.")
        student = {**student, **snapshot["profile"]}
    terms = b.get("quote") or quote(p, room)
    if terms["deposit_amount"] and not (prepaid or invitation):
        raise HTTPException(409, "Security deposit must be confirmed before check-in.")
    async with db.atomic("resident:" + b["student_id"]):
        if await db.bookings.find_one({"student_id": b["student_id"], "id": {"$ne": b["id"]},
                                       "status": {"$in": ["holding", "accepted"]}}):
            raise HTTPException(409, "Resolve the existing reservation first.")
        if await db.stays.find_one({"student_id": b["student_id"], "status": {"$ne": "checked_out"}}):
            raise HTTPException(409, "This student already has a stay. Complete checkout first.")
    stay = Stay(
        student_id=b["student_id"],
        student_name=student.get("full_name") or b.get("student_name", ""),
        owner_id=b["owner_id"],
        property_id=b["property_id"],
        property_name=p.get("name", ""),
        room_id=room["id"],
        room_number=room["room_number"],
        room_type=room["room_type"],
        floor=room.get("floor", 1),
        rent_amount=terms["rent_amount"],
        bed=bed,
        resident={
            k: student.get(k, "")
            for k in (
                "full_name",
                "phone",
                "email",
                "avatar_url",
                "college",
                "course",
                "city",
                "guardian_name",
                "guardian_phone",
            )
        },
        location={k: p.get(k, "") for k in ("city", "address", "name")},
        deposit_amount=terms["deposit_amount"],
        check_in=b.get("move_in_date") or today_iso(),
        created_at=now_iso(),
    )
    await db.stays.insert_one(
        {
            **stay.model_dump(),
            "booking_id": booking_id,
            "original_rent": stay.rent_amount,
            "conversation_id": b.get("conversation_id"),
            "house_rules": b.get("house_rules", p.get("rules", {}).get("house_rules", [])),
            "signed_at": None,
        }
    )
    # Close other open applications once the resident has chosen a stay.
    await db.bookings.update_many(
        {"student_id": b["student_id"], "id": {"$ne": b["id"]}, "status": {"$in": ["new", "invited"]}},
        {"$set": {"status": "rejected", "decided_at": now_iso()}},
    )
    await db.rooms.update_one({"id": room["id"]}, {"$inc": {"beds_occupied": 1}})
    await db.bookings.update_one(
        {"id": booking_id},
        {
            "$set": {
                "status": "approved",
                "stay_id": stay.id,
                "bed": bed,
                "move_in_date": stay.check_in,
                "student_name": stay.student_name,
                "reviewed_at": now_iso() if prepaid or invitation else None,
                "reviewed_by": b["owner_id"] if prepaid or invitation else None,
                "room_id": room["id"],
                "room_number": room["room_number"],
                "decided_at": now_iso(),
            }
        },
    )
    text = (
        f"Room {room['room_number']} · Bed {bed} allocated from {stay.check_in}. "
        f"Rent ₹{stay.rent_amount:,.2f}/month. Open My Stay for rent, the agreement and rules."
    )
    await booking_event(b, text)
    await _create_stay_charges(stay, prepaid)
    await notify(stay.student_id, "Room allocated", text, "/student/stay", "success")
    if not stay.agreement_signed:
        await notify(stay.student_id, "Agreement ready for review",
                     stay.property_name + " · Room " + stay.room_number, "/student/stay?tab=agreement")
    await notify(
        stay.owner_id,
        "New tenant",
        f"{stay.student_name} · Room {stay.room_number}",
        f"/owner/properties/{p['id']}?tab=tenants",
        "success",
    )
    return {"ok": True, "stay_id": stay.id, "room_number": room["room_number"]}


async def _create_stay_charges(stay: "Stay", prepaid=None) -> None:
    from models.nexus import Payment
    from lib.util import month_label

    month = month_label(date.fromisoformat(stay.check_in))
    pay = Payment(
        student_id=stay.student_id,
        student_name=stay.student_name,
        owner_id=stay.owner_id,
        property_id=stay.property_id,
        property_name=stay.property_name,
        stay_id=stay.id,
        type="rent",
        description=f"Rent - {month}",
        amount=stay.rent_amount,
        due_date=stay.check_in or today_iso(),
        rent_month=month,
        created_at=now_iso(),
    )
    if pay.amount:
        await db.payments.insert_one(pay.model_dump())
    if prepaid:
        await db.payments.update_one({"id": prepaid}, {"$set": {"stay_id": stay.id}})
    elif stay.deposit_amount:
        # A stay charge has no pending booking to release or allocate when paid.
        deposit = Payment(
            student_id=stay.student_id, student_name=stay.student_name, owner_id=stay.owner_id,
            property_id=stay.property_id, property_name=stay.property_name, stay_id=stay.id,
            type="deposit", description="Security deposit", amount=stay.deposit_amount,
            due_date=stay.check_in or today_iso(), created_at=now_iso(),
        )
        await db.payments.insert_one(deposit.model_dump())
        await notify(stay.student_id, "Security deposit due",
                     f"{stay.property_name} · ₹{deposit.amount:,.2f}", "/student/stay?tab=bills&payment=" + deposit.id)


@router.post("/owner/bookings/{booking_id}/reject")
async def reject_booking(booking_id: str, member: dict = Depends(owner_member)):
    b = await db.bookings.find_one({"id": booking_id}, {"_id": 0})
    if not b or (member["role"] != "admin" and b["owner_id"] != member["user_id"]):
        raise not_found()
    async with db.atomic(b["property_id"]):
        await decide(b, [b["status"]] if b["status"] in ("new", "invited", "accepted") else [],
                     "Cancelled by owner" if b["status"] in ("invited", "accepted") else "Rejected")
    return {"ok": True}


async def clear_invitation_alert(b):
    links = [path + "?invitation=" + b["id"] for path in ("/student/stay", "/student/roommates")]
    await db.notifications.update_many(
        {"user_id": b["student_id"], "link": {"$in": links}, "read": False}, {"$set": {"read": True}}
    )


async def decide(b, statuses, reason="Declined by tenant"):
    result = await db.bookings.update_one(
        {"id": b["id"], "status": {"$in": statuses}},
        {"$set": {"status": "rejected", "survey_pending": False, "decision": reason, "decided_at": now_iso()}},
    )
    if not result.modified_count:
        raise HTTPException(409, "Already decided")
    if b.get("source") == "owner":
        await clear_invitation_alert(b)
    await booking_event(b, reason, student=reason in ("Declined by tenant", "Withdrawn by tenant"))
    await notify(b["student_id"], "Request closed", b["property_name"], "/student/stay")


class RoomGroup(BaseModel):
    room_type: Literal["single", "double", "triple", "custom"]
    label: str = Field(min_length=1, max_length=100)
    beds_total: int = Field(ge=1, le=8)
    rent_amount: float = Field(gt=0, allow_inf_nan=False)


class Invite(BaseModel):
    expected_rent: float | None = None
    expected_deposit: float | None = None
    email: EmailStr
    room_id: str | None = None
    bed: int | None = Field(default=None, ge=1, le=8)
    room_group: RoomGroup | None = None
    survey_required: bool = False
    move_in: date


@router.post("/owner/properties/{pid}/invite")
async def invite(pid: str, body: Invite, member: dict = Depends(owner_member)):
    if bool(body.room_id) != bool(body.bed) or (body.room_group and body.room_id):
        raise HTTPException(422, "Choose either a room type or a specific vacant bed.")
    if body.move_in.isoformat() < today_iso():
        raise HTTPException(422, "Choose today or a future move-in date.")
    async with db.atomic(pid):
        p = await _own_property(member, pid)
        if p["status"] != "active":
            raise HTTPException(409, "Property approval required")
        student = await db.users.find_one({"role": "student", "email": body.email.lower()})
        if not student:
            raise HTTPException(404, "Ask the student to register with this email first.")
        uid = student["user_id"]
        if await db.stays.find_one({"student_id": uid, "status": {"$ne": "checked_out"}}):
            raise HTTPException(409, "Student already has an active stay.")
        if await db.bookings.find_one({"student_id": uid, "property_id": pid, "status": {"$in": OPEN_BOOKINGS}}):
            raise HTTPException(409, "This student already has an open request or invitation.")
        rooms, _, free, slots = await vacancies(pid)
        eligible = [r for r in rooms if free[r["id"]] and slots[group_key(pid, group_for(r))] > 0]
        if body.room_id:
            r = next((r for r in eligible if r["id"] == body.room_id and body.bed in free[r["id"]]), None)
        else:
            groups = {group_key(pid, group_for(r)): r for r in eligible}
            if not body.room_group and len(groups) > 1:
                raise HTTPException(422, "Choose the room type and rate to offer.")
            r = (groups.get(group_key(pid, body.room_group.model_dump())) if body.room_group
                 else next(iter(groups.values()), None))
        if not r:
            raise HTTPException(409, "This vacancy is no longer available. Refresh the listing.")
        terms = quote(p, r)
        if (body.expected_rent is not None and body.expected_rent != terms["rent_amount"]) or (
            body.expected_deposit is not None and body.expected_deposit != terms["deposit_amount"]
        ):
            raise HTTPException(409, "Pricing changed. Refresh before inviting the student.")
        b = Booking(
            property_id=pid, property_name=p["name"], owner_id=p["owner_id"], student_id=uid,
            student_name=student["full_name"], student_email=student["email"], room_id=body.room_id,
            room_number=r["room_number"] if body.room_id else "", room_type_pref=r["room_type"],
            move_in_date=body.move_in.isoformat(), created_at=now_iso(), status="invited",
        )
        record = {**b.model_dump(), "source": "owner", "house_rules": p.get("rules", {}).get("house_rules", []),
                  "bed": body.bed, "quote": terms, "survey_required": body.survey_required,
                  "room_group": None if body.room_id else group_for(r)}
        await db.bookings.insert_one(record)
        place = (f"Room {b.room_number} · Bed {body.bed} reserved" if body.room_id
                 else f"{category(r)} · {r['beds_total']} per room · Bed assigned later")
        survey = "Compatibility survey " + ("required" if body.survey_required else "optional")
        await booking_event(record, f"Invitation from {body.move_in} · {place}. {survey}. Complete your profile and documents, then accept in My Stay. Charges follow room allocation.")
        await notify(uid, "Hostel invitation", f"{p['name']} · {place} · {survey}", "/student/stay?invitation=" + b.id)
        return {"id": b.id}


class Decision(BaseModel):
    accept: bool
    share_profile: bool = False
    signature: str = Field(default="", max_length=120)


@router.post("/student/invitations/{bid}")
async def respond(bid: str, body: Decision, member: dict = Depends(current_member)):
    b = await db.bookings.find_one({"id": bid, "student_id": member["user_id"], "status": "invited"})
    if not b:
        raise not_found()
    async with db.atomic(b["property_id"]), db.atomic("resident:" + member["user_id"]):
        if not body.accept:
            await decide(b, ["invited"])
            await notify(
                b["owner_id"],
                "Invitation declined",
                b["student_name"],
                f"/owner/properties/{b['property_id']}?tab=requests",
            )
            return {"ok": True}
        owner_offer = b.get("source") == "owner"
        if owner_offer:
            if not body.share_profile:
                raise HTTPException(422, "Accept and share your profile and supporting documents first.")
        elif not body.signature.strip() or body.signature.strip().casefold() != member["full_name"].strip().casefold():
            raise HTTPException(422, "Sign with your registered name.")
        b = await db.bookings.find_one({"id": bid, "student_id": member["user_id"], "status": "invited"})
        if not b:
            raise HTTPException(409, "Invitation changed.")
        p = await db.properties.find_one({"id": b["property_id"], "status": "active"})
        if not p:
            raise HTTPException(409, "Property must be active")
        if await db.stays.find_one({"student_id": b["student_id"], "status": {"$ne": "checked_out"}}) or (
            await db.bookings.find_one({"student_id": b["student_id"], "status": {"$in": ["accepted", "holding"]}})
        ):
            raise HTTPException(409, "Resolve the current stay or accepted reservation first.")
        if b.get("room_group") and not await available_options(b, p, compare=False):
            raise HTTPException(409, "No vacancy remains for this offer. Contact the owner for another option.")
        accepted = {"accepted_at": now_iso()}
        if owner_offer:
            await submit_profile(b)
            done = completed_profile(await db.roommate_profiles.find_one({"student_id": b["student_id"]}))
            if b.get("survey_required") and not done:
                raise HTTPException(422, "Complete the compatibility survey before accepting this invitation.")
            await clear_invitation_alert(b)
            accepted.update(status="accepted", submitted=True, survey_completed=done, survey_pending=False)
            await db.bookings.update_one({"id": bid, "status": "invited"}, {"$set": accepted})
            await booking_event(b, "Invitation accepted. Profile and documents shared for room allocation.", student=True)
            await notify(b["owner_id"], "Review tenant documents", b["student_name"] + " · " + b["property_name"],
                         f"/owner/properties/{b['property_id']}?tab=requests")
            return {**b, **accepted}

        # A student-initiated deposit offer retains the existing deposit-first process.
        accepted["offer_signature"] = body.signature.strip()
        await db.bookings.update_one({"id": bid, "status": "invited"}, {"$set": accepted})
        await booking_event(b, "Offer accepted. Complete the deposit for owner review.", student=True)
        return await hold_deposit(p, {**b, **accepted})


@router.post("/student/invitations/{bid}/withdraw")
async def withdraw(bid: str, member: dict = Depends(current_member)):
    b = await db.bookings.find_one({"id": bid, "student_id": member["user_id"], "status": "accepted"})
    if not b:
        raise not_found()
    async with db.atomic(b["property_id"]):
        await decide(b, ["accepted"], "Withdrawn by tenant")
        await notify(b["owner_id"], "Invitation withdrawn", b["student_name"],
                     f"/owner/properties/{b['property_id']}?tab=requests")
    return {"ok": True}


async def hold_deposit(p, b):
    """A reservation is a single student commitment, distinct from the eventual stay."""
    from models.nexus import Payment

    async with db.atomic("resident:" + b["student_id"]):
        if await db.stays.find_one(
            {"student_id": b["student_id"], "status": {"$ne": "checked_out"}}
        ) or await db.bookings.find_one({"student_id": b["student_id"], "status": {"$in": ["holding", "accepted"]}}):
            raise HTTPException(409, "You already have a stay or a deposit reservation.")
        await submit_profile(b)
        placement = {}
        if not b.get("room_group"):
            choice = Allocation(room_id=b["room_id"], bed=b["bed"]) if b.get("bed") else Allocation()
            placement = await select_bed(b, p, choice)
        pay = Payment(
            student_id=b["student_id"],
            student_name=b["student_name"],
            owner_id=b["owner_id"],
            property_id=p["id"],
            property_name=p["name"],
            type="deposit",
            description="Security deposit",
            amount=b["quote"]["deposit_amount"],
            due_date=today_iso(),
            created_at=now_iso(),
        )
        await db.payments.insert_one({**pay.model_dump(), "booking_id": b["id"]})
        changes = {**placement, "status": "holding", "payment_id": pay.id, "submitted": True}
        result = await db.bookings.update_one({"id": b["id"], "status": b["status"]}, {"$set": changes})
        if not result.modified_count:
            raise HTTPException(409, "Request changed. Refresh your bookings.")
        await booking_event(
            b, f"Capacity reserved. Profile submitted for a ₹{pay.amount:,.2f} deposit.", student=True
        )
        await notify(
            b["owner_id"],
            "Deposit reservation",
            b["student_name"] + " · " + p["name"],
            f"/owner/properties/{p['id']}?tab=requests",
        )
        return {**b, **changes}


@router.post("/student/bookings/{bid}/submit")
async def submit_again(bid: str, member: dict = Depends(current_member)):
    """Support reservations made before document checks and student corrections."""
    b = await db.bookings.find_one({"id": bid, "student_id": member["user_id"], "status": {"$in": ["accepted", "holding"]}})
    if not b:
        raise not_found()
    async with db.atomic(b["property_id"]):
        if not await db.bookings.find_one({"id": bid, "status": b["status"]}):
            raise HTTPException(409, "Reservation already resolved")
        await submit_profile(b)
        await db.bookings.update_one({"id": bid}, {"$set": {"submitted": True}})
        await booking_event(b, "Updated admission documents submitted.", student=True)
        await notify(
            b["owner_id"],
            "Documents updated",
            b["student_name"],
            f"/owner/properties/{b['property_id']}?tab=requests",
        )
    return {"ok": True}
