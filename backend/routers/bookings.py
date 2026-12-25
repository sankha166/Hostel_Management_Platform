"""Booking requests: students request to book; owners approve/reject.
Approval creates the stay (allocation), bumps room occupancy, and opens a chat."""

from fastapi import APIRouter, Depends, HTTPException

from lib.authz import current_member, not_found, owner_member
from lib.db import db
from lib.inventory import bed_map, quote, category, reserved
from lib.notify import notify
from routers.properties import _own_property
from pydantic import BaseModel, Field, EmailStr
from datetime import date
from lib.util import now_iso, today_iso
from models.nexus import Booking, BookingIn, new_id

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
            "status": {"$in": ["new", "holding", "invited"]},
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
    if body.priority:
        if not room or not body.category or not quote(p, room)["deposit_amount"]:
            raise HTTPException(422, "Choose a category with a security deposit")
        return await hold_deposit(p, room, booking)
    await db.bookings.insert_one(
        {
            **booking.model_dump(),
            "house_rules": p.get("rules", {}).get("house_rules", []),
            "quote": quote(p, room) if room else None,
        }
    )
    # open/refresh the conversation with the owner so Requests/Chat has context
    await _ensure_conversation(member, p, booking)
    if room and not quote(p, room)["deposit_amount"] and p.get("rules", {}).get("quick"):
        await _allocate(
            booking.id, {"role": "owner", "user_id": p["owner_id"], "full_name": p.get("owner_name")}
        )
        booking.status = "approved"
    else:
        await notify(booking.owner_id, "New booking request", booking.student_name + " · " + booking.property_name,
                     f"/owner/properties/{p['id']}?tab=requests")
    return booking


async def _ensure_conversation(member: dict, p: dict, booking: Booking) -> None:
    owner_id = p.get("owner_id", "")
    text = booking.message or f"Booking request for {p.get('name', '')}"
    conv = await db.conversations.find_one(
        {"participants": {"$all": [member["user_id"], owner_id]}, "property_id": p["id"]}
    )
    if not conv:
        from models.nexus import Conversation

        c = Conversation(
            participants=[member["user_id"], owner_id],
            participant_info={
                member["user_id"]: {"name": member.get("full_name") or "Student", "role": "student"},
                owner_id: {"name": p.get("owner_name", "Owner"), "role": "owner"},
            },
            property_id=p["id"],
            property_name=p.get("name", ""),
            last_message=text,
            last_at=now_iso(),
            created_at=now_iso(),
        )
        await db.conversations.insert_one(c.model_dump())
        conv = c.model_dump()
    from models.nexus import Message

    m = Message(
        conversation_id=conv["id"],
        sender_id=member["user_id"],
        sender_name=member.get("full_name") or "Student",
        text="Booking request: " + text,
        created_at=now_iso(),
    )
    await db.messages.insert_one(m.model_dump())
    await db.conversations.update_one(
        {"id": conv["id"]}, {"$set": {"last_message": m.text, "last_at": m.created_at}}
    )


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
    if property_id:
        return docs
    out = []
    for b in docs:
        p = await db.properties.find_one({"id": b["property_id"]}, {"_id": 0, "name": 1, "city": 1})
        out.append({**b, "property_city": (p or {}).get("city", "")})
    return out


@router.post("/owner/bookings/{booking_id}/approve")
async def approve_booking(booking_id: str, member: dict = Depends(owner_member)):
    b = await db.bookings.find_one({"id": booking_id}, {"_id": 0})
    if not b or (member["role"] != "admin" and b["owner_id"] != member["user_id"]):
        raise not_found()
    if b["status"] != "new":
        raise HTTPException(status_code=409, detail="Request already decided")
    async with db.atomic(b["property_id"]):
        return await _allocate(booking_id, member)


async def _allocate(booking_id, member, signature="", prepaid=None):
    b = await db.bookings.find_one({"id": booking_id})
    if not b or b["status"] != ("holding" if prepaid else "invited" if signature else "new"):
        raise HTTPException(409, "Request already decided")
    p = await db.properties.find_one({"id": b["property_id"], "status": "active"})
    if not p:
        raise HTTPException(409, "Property is not approved")
    if not prepaid and not signature and not p.get("listed", True):
        raise HTTPException(409, "Listing is paused")
    q = {"property_id": p["id"], "status": "active"}
    if b.get("room_id"):
        q["id"] = b["room_id"]
    rooms = await db.rooms.find(q).to_list(None)
    holds = await reserved([p["id"]])
    room = next(
        (
            r
            for r in rooms
            if r["beds_occupied"] + (0 if signature or prepaid else holds[r["id"]]) < r["beds_total"]
        ),
        None,
    )
    if not room:
        raise HTTPException(409, "No beds available in this room")
    stays = await db.stays.find({"room_id": room["id"], "status": {"$ne": "checked_out"}}).to_list(None)
    used = bed_map(room, stays)
    if not signature and not prepaid:
        for pending in await db.bookings.find(
            {"room_id": room["id"], "status": {"$in": ["invited", "holding"]}}
        ).to_list(None):
            used[pending["bed"]] = "invited"
    bed = b.get("bed") or next((i for i in range(1, room["beds_total"] + 1) if i not in used), None)
    if not bed or bed in used or bed > room["beds_total"]:
        raise HTTPException(409, "This bed is unavailable")
    student = await db.users.find_one({"user_id": b["student_id"], "role": "student"})
    if not student:
        raise not_found()
    terms = b.get("quote") or quote(p, room)
    async with db.atomic("resident:" + b["student_id"]):
        if not prepaid and await db.bookings.find_one({"student_id": b["student_id"], "status": "holding"}):
            raise HTTPException(409, "Resolve your deposit reservation first.")
        if await db.stays.find_one({"student_id": b["student_id"], "status": {"$ne": "checked_out"}}):
            raise HTTPException(409, "This student already has a stay. Complete checkout first.")
    from models.nexus import Stay

    stay = Stay(
        student_id=b["student_id"],
        student_name=b.get("student_name", ""),
        owner_id=b["owner_id"],
        property_id=b["property_id"],
        property_name=p.get("name", ""),
        room_id=room["id"],
        room_number=room["room_number"],
        room_type=room["room_type"],
        floor=room.get("floor", 1),
        rent_amount=terms["rent_amount"],
        bed=bed,
        signature=signature,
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
        agreement_signed=today_iso() if signature else None,
        created_at=now_iso(),
    )
    await db.stays.insert_one(
        {
            **stay.model_dump(),
            "house_rules": b.get("house_rules", p.get("rules", {}).get("house_rules", [])),
            "signed_at": now_iso() if signature else None,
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
                "room_id": room["id"],
                "room_number": room["room_number"],
                "decided_at": now_iso(),
            }
        },
    )
    # notify the student in chat
    conv = await db.conversations.find_one(
        {"participants": {"$all": [b["student_id"], b["owner_id"]]}, "property_id": b["property_id"]}
    )
    if not conv:
        from models.nexus import Conversation

        c = Conversation(
            participants=[b["student_id"], b["owner_id"]],
            participant_info={
                b["owner_id"]: {
                    "name": member.get("full_name") or p.get("owner_name", "Owner"),
                    "role": "owner",
                },
                b["student_id"]: {"name": b.get("student_name", "Student"), "role": "student"},
            },
            property_id=b["property_id"],
            property_name=p.get("name", ""),
            created_at=now_iso(),
        )
        await db.conversations.insert_one(c.model_dump())
        conv = c.model_dump()
    text = (
        f"Your booking for {p.get('name', '')} is approved! Room {room['room_number']} "
        f"({room['room_type']} sharing) from {stay.check_in}. Rent ₹{stay.rent_amount:,.2f}/month."
    )
    from models.nexus import Message

    m = Message(
        conversation_id=conv["id"],
        sender_id=b["owner_id"],
        sender_name=member.get("full_name") or p.get("owner_name", "Owner"),
        text=text,
        created_at=now_iso(),
    )
    await db.messages.insert_one(m.model_dump())
    await db.conversations.update_one(
        {"id": conv["id"]}, {"$set": {"last_message": text, "last_at": m.created_at}}
    )
    # first rent due now
    await _create_first_rent(stay, prepaid)
    await notify(stay.student_id, "Room allocated", text, "/student/stay", "success")
    await notify(
        stay.owner_id,
        "New tenant",
        f"{stay.student_name} · Room {stay.room_number}",
        f"/owner/properties/{p['id']}?tab=tenants",
        "success",
    )
    return {"ok": True, "stay_id": stay.id, "room_number": room["room_number"]}


async def _create_first_rent(stay: "Stay", prepaid=None) -> None:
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
        return
    if stay.deposit_amount:
        fee = Payment(
            student_id=stay.student_id,
            student_name=stay.student_name,
            owner_id=stay.owner_id,
            property_id=stay.property_id,
            property_name=stay.property_name,
            stay_id=stay.id,
            type="deposit",
            description="Security deposit",
            amount=stay.deposit_amount,
            due_date=pay.due_date,
            created_at=now_iso(),
        )
        await db.payments.insert_one(fee.model_dump())


@router.post("/owner/bookings/{booking_id}/reject")
async def reject_booking(booking_id: str, member: dict = Depends(owner_member)):
    b = await db.bookings.find_one({"id": booking_id}, {"_id": 0})
    if not b or (member["role"] != "admin" and b["owner_id"] != member["user_id"]):
        raise not_found()
    async with db.atomic(b["property_id"]):
        await decide(b, ["new", "invited"], "Cancelled by owner" if b["status"] == "invited" else "Rejected")
    return {"ok": True}


async def decide(b, statuses, reason="Declined by tenant"):
    result = await db.bookings.update_one(
        {"id": b["id"], "status": {"$in": statuses}},
        {"$set": {"status": "rejected", "decision": reason, "decided_at": now_iso()}},
    )
    if not result.modified_count:
        raise HTTPException(409, "Already decided")
    await notify(b["student_id"], "Request closed", b["property_name"], "/student")


class Invite(BaseModel):
    email: EmailStr
    room_id: str
    bed: int = Field(ge=1, le=8)
    move_in: date


@router.post("/owner/properties/{pid}/invite")
async def invite(pid: str, body: Invite, member: dict = Depends(owner_member)):
    async with db.atomic(pid):
        p = await _own_property(member, pid)
        if p["status"] != "active":
            raise HTTPException(409, "Property approval required")
        r = await db.rooms.find_one({"property_id": pid, "id": body.room_id, "status": "active"})
        student = await db.users.find_one({"role": "student", "email": body.email.lower()})
        if not student:
            raise HTTPException(404, "Ask the student to register with this email first.")
        if await db.stays.find_one({"student_id": student["user_id"], "status": {"$ne": "checked_out"}}):
            raise HTTPException(409, "Student already has an active stay.")
        if not r or body.bed > r["beds_total"] or body.move_in.isoformat() < today_iso():
            raise HTTPException(422, "Check the selected bed and move-in date.")
        stays = await db.stays.find({"room_id": r["id"], "status": {"$ne": "checked_out"}}).to_list(None)
        if body.bed in bed_map(r, stays) or await db.bookings.find_one(
            {
                "status": {"$in": ["invited", "holding"]},
                "$or": [
                    {"room_id": r["id"], "bed": body.bed},
                    {"student_id": student["user_id"], "property_id": pid},
                ],
            }
        ):
            raise HTTPException(409, "Bed occupied or invitation already pending")
        b = Booking(
            property_id=pid,
            property_name=p["name"],
            owner_id=p["owner_id"],
            student_id=student["user_id"],
            student_name=student["full_name"],
            student_email=student["email"],
            room_number=r["room_number"],
            room_id=r["id"],
            room_type_pref=r["room_type"],
            move_in_date=body.move_in.isoformat(),
            created_at=now_iso(),
        )
        await db.bookings.insert_one(
            {
                **b.model_dump(),
                "source": "owner",
                "house_rules": p.get("rules", {}).get("house_rules", []),
                "status": "invited",
                "bed": body.bed,
                "quote": quote(p, r),
            }
        )
        await notify(
            b.student_id,
            "Room invitation",
            f"{p['name']} · Room {b.room_number} · Bed {body.bed}",
            "/student/stay",
        )
        return {"id": b.id}


class Decision(BaseModel):
    accept: bool
    signature: str = Field(default="", max_length=120)


@router.post("/student/invitations/{bid}")
async def respond(bid: str, body: Decision, member: dict = Depends(current_member)):
    b = await db.bookings.find_one({"id": bid, "student_id": member["user_id"], "status": "invited"})
    if not b:
        raise not_found()
    async with db.atomic(b["property_id"]):
        if not body.accept:
            await decide(b, ["invited"])
            await notify(
                b["owner_id"],
                "Invitation declined",
                b["student_name"],
                f"/owner/properties/{b['property_id']}?tab=requests",
            )
            return {"ok": True}
        if (
            not body.signature.strip()
            or body.signature.strip().casefold() != member["full_name"].strip().casefold()
        ):
            raise HTTPException(422, "Sign with your registered name.")
        return await _allocate(bid, {"full_name": "Property owner"}, body.signature.strip())


async def hold_deposit(p, room, b):
    """Called inside the inventory lock. Keep the same bed until payment or explicit release."""
    from models.nexus import Payment

    async with db.atomic("resident:" + b.student_id):
        if await db.stays.find_one(
            {"student_id": b.student_id, "status": {"$ne": "checked_out"}}
        ) or await db.bookings.find_one({"student_id": b.student_id, "status": "holding"}):
            raise HTTPException(409, "You already have a stay or deposit reservation.")
        used = bed_map(room, await db.stays.find({"room_id": room["id"]}).to_list(None))
        for other in await db.bookings.find(
            {"room_id": room["id"], "status": {"$in": ["invited", "holding"]}}
        ).to_list(None):
            used[other["bed"]] = "held"
        bed = next((i for i in range(1, room["beds_total"] + 1) if i not in used), None)
        if not bed:
            raise HTTPException(409, "No vacancies")
        terms = quote(p, room)
        pay = Payment(
            student_id=b.student_id,
            student_name=b.student_name,
            owner_id=b.owner_id,
            property_id=b.property_id,
            property_name=b.property_name,
            type="deposit",
            description="Security deposit",
            amount=terms["deposit_amount"],
            due_date=today_iso(),
            created_at=now_iso(),
        )
        b.status = "holding"
        b.payment_id = pay.id
        await db.payments.insert_one({**pay.model_dump(), "booking_id": b.id})
        await db.bookings.insert_one(
            {
                **b.model_dump(),
                "quote": terms,
                "house_rules": p.get("rules", {}).get("house_rules", []),
                "bed": bed,
            }
        )
        await notify(
            b.owner_id,
            "Deposit reservation",
            b.student_name + " · " + b.property_name,
            f"/owner/properties/{b.property_id}?tab=requests",
        )
        return b
