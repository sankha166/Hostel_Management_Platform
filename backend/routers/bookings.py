"""Booking requests: students request to book; owners approve/reject.
Approval creates the stay (allocation), bumps room occupancy, and opens a chat."""

from fastapi import APIRouter, Depends, HTTPException

from lib.authz import current_member, not_found, owner_member
from lib.db import db, atomic
from lib.inventory import remaining, unlocked
from lib.verification import public_filter
from lib.util import now_iso, today_iso
from models.nexus import Booking, BookingIn

router = APIRouter()


@router.post("/bookings", response_model=Booking)
@atomic
async def create_booking(body: BookingIn, member: dict = Depends(current_member)):
    if member["role"] != "student":
        raise HTTPException(status_code=403, detail="Students only — sign in with a student account")
    p = await db.properties.find_one({"id": body.property_id, **public_filter()}, {"_id": 0})
    if not p:
        raise not_found()
    room = None
    if body.room_id:
        room = await db.rooms.find_one({"id": body.room_id, "property_id": body.property_id}, {"_id": 0})
        if not room or room["status"]!="active":
            raise not_found()
        await remaining([room])
        if not room["beds_left"]:
            raise HTTPException(status_code=409, detail="That room just filled up — pick another")
    existing = await db.bookings.find_one(
        {"student_id": member["user_id"], "property_id": body.property_id, "status": "new"})
    if existing:
        raise HTTPException(status_code=409, detail="You already have a pending request for this property")
    booking = Booking(
        property_id=body.property_id,
        property_name=p.get("name", ""),
        owner_id=p.get("owner_id", ""),
        student_id=member["user_id"],
        student_name=member.get("full_name") or "Student",
        student_email=member.get("email", ""),
        room_id=body.room_id,
        room_number=(room or {}).get("room_number", ""),
        room_type_pref=(room or {}).get("room_type", ""),
        message=body.message,
        move_in_date=body.move_in_date or today_iso(),
        created_at=now_iso(),
    )
    await db.bookings.insert_one(booking.model_dump())
    # open/refresh the conversation with the owner so Requests/Chat has context
    await _ensure_conversation(member, p, booking)
    return booking


async def _ensure_conversation(member: dict, p: dict, booking: Booking) -> None:
    owner_id = p.get("owner_id", "")
    text = booking.message or f"Booking request for {p.get('name', '')}"
    conv = await db.conversations.find_one(
        {"participants": {"$all": [member["user_id"], owner_id]}, "property_id": p["id"]})
    if not conv:
        from models.nexus import Conversation
        c = Conversation(participants=[member["user_id"], owner_id],
                         participant_info={
                             member["user_id"]: {"name": member.get("full_name") or "Student", "role": "student"},
                             owner_id: {"name": p.get("owner_name", "Owner"), "role": "owner"},
                         },
                         property_id=p["id"], property_name=p.get("name", ""),
                         last_message=text, last_at=now_iso(), created_at=now_iso())
        await db.conversations.insert_one(c.model_dump())
        conv = c.model_dump()
    from models.nexus import Message
    m = Message(conversation_id=conv["id"], sender_id=member["user_id"],
                sender_name=member.get("full_name") or "Student",
                text="Booking request: " + text,
                created_at=now_iso())
    await db.messages.insert_one(m.model_dump())
    await db.conversations.update_one({"id": conv["id"]},
                                      {"$set": {"last_message": m.text, "last_at": m.created_at}})


@router.get("/student/bookings")
async def my_bookings(member: dict = Depends(current_member)):
    if member["role"] == "admin":
        q = {}
    else:
        q = {"student_id": member["user_id"]}
    docs = await db.bookings.find(q, {"_id": 0}).sort("created_at", -1).to_list(100)
    return docs


@router.get("/owner/bookings")
async def owner_bookings(member: dict = Depends(owner_member)):
    q = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    docs = await db.bookings.find(q, {"_id": 0}).sort("created_at", -1).to_list(200)
    out = []
    for b in docs:
        p = await db.properties.find_one({"id": b["property_id"]}, {"_id": 0, "name": 1, "city": 1})
        out.append({**b, "property_city": (p or {}).get("city", "")})
    return out


@router.post("/owner/bookings/{booking_id}/approve")
@atomic
async def approve_booking(booking_id: str, member: dict = Depends(owner_member)):
    b = await db.bookings.find_one({"id": booking_id}, {"_id": 0})
    if not b or (member["role"] != "admin" and b["owner_id"] != member["user_id"]):
        raise not_found()
    if b["status"] != "new":
        raise HTTPException(status_code=409, detail="Request already decided")
    await unlocked(student_id=b["student_id"])
    if await db.stays.find_one({"student_id":b["student_id"],"status":{"$in":["active","notice_given"]}}):
        raise HTTPException(409,"Student already has a stay")
    room = None
    if b.get("room_id"):
        room = await db.rooms.find_one({"id": b["room_id"],"property_id":b["property_id"],"status":"active"}, {"_id": 0})
        if not room:
            raise not_found()
        await remaining([room])
        if not room["beds_left"]:
            raise HTTPException(409,"Room is full")
    if room is None:
        # pick the first room with a free bed, matching preference if possible
        rooms = await db.rooms.find({"property_id": b["property_id"], "status": "active"}, {"_id": 0}).to_list(500)
        await remaining(rooms)
        pref = [r for r in rooms if r.get("room_type") == b.get("room_type_pref") and r["beds_left"]>0]
        free = [r for r in rooms if r["beds_left"]>0]
        room = (pref or free or [None])[0]
    if room is None:
        raise HTTPException(status_code=409, detail="No beds available in this property")
    p = await db.properties.find_one({"id": b["property_id"],**public_filter()}, {"_id": 0})
    if not p:
        raise not_found()
    from models.nexus import Stay
    stay = Stay(
        student_id=b["student_id"], student_name=b.get("student_name", ""),
        owner_id=b["owner_id"], property_id=b["property_id"], property_name=p.get("name", ""),
        room_id=room["id"], room_number=room["room_number"], room_type=room["room_type"],
        floor=room.get("floor", 1), rent_amount=room.get("rent_amount", 0),
        deposit_amount=room.get("rent_amount", 0), check_in=b.get("move_in_date") or today_iso(),
        agreement_signed=None, created_at=now_iso(),
    )
    await db.stays.insert_one(stay.model_dump())
    await db.rooms.update_one({"id": room["id"]}, {"$inc": {"beds_occupied": 1}})
    await db.bookings.update_one({"id": booking_id},
                                 {"$set": {"status": "approved", "room_id": room["id"],
                                           "room_number": room["room_number"], "decided_at": now_iso()}})
    # notify the student in chat
    conv = await db.conversations.find_one(
        {"participants": {"$all": [b["student_id"], b["owner_id"]]}, "property_id": b["property_id"]})
    if not conv:
        from models.nexus import Conversation
        c = Conversation(participants=[b["student_id"], b["owner_id"]],
                         participant_info={
                             b["owner_id"]: {"name": member.get("full_name") or p.get("owner_name", "Owner"), "role": "owner"},
                             b["student_id"]: {"name": b.get("student_name", "Student"), "role": "student"},
                         },
                         property_id=b["property_id"], property_name=p.get("name", ""),
                         created_at=now_iso())
        await db.conversations.insert_one(c.model_dump())
        conv = c.model_dump()
    text = (f"Your booking for {p.get('name', '')} is approved! Room {room['room_number']} "
            f"({room['room_type']} sharing) from {stay.check_in}. Rent ₹{room['rent_amount']:,.0f}/month.")
    from models.nexus import Message
    m = Message(conversation_id=conv["id"], sender_id=b["owner_id"],
                sender_name=member.get("full_name") or p.get("owner_name", "Owner"),
                text=text, created_at=now_iso())
    await db.messages.insert_one(m.model_dump())
    await db.conversations.update_one({"id": conv["id"]},
                                      {"$set": {"last_message": text, "last_at": m.created_at}})
    # first rent due now
    await _create_first_rent(stay)
    return {"ok": True, "stay_id": stay.id, "room_number": room["room_number"]}


async def _create_first_rent(stay: "Stay") -> None:
    from models.nexus import Payment
    from lib.util import month_label
    pay = Payment(
        student_id=stay.student_id, student_name=stay.student_name, owner_id=stay.owner_id,
        property_id=stay.property_id, property_name=stay.property_name, stay_id=stay.id,
        type="rent", description=f"Rent - {month_label()}", amount=stay.rent_amount,
        due_date=stay.check_in or today_iso(), rent_month=month_label(), created_at=now_iso(),
    )
    await db.payments.insert_one(pay.model_dump())


@router.post("/owner/bookings/{booking_id}/reject")
@atomic
async def reject_booking(booking_id: str, member: dict = Depends(owner_member)):
    b = await db.bookings.find_one({"id": booking_id}, {"_id": 0})
    if not b or (member["role"] != "admin" and b["owner_id"] != member["user_id"]):
        raise not_found()
    if b["status"] != "new":
        raise HTTPException(status_code=409, detail="Request already decided")
    await db.bookings.update_one({"id": booking_id},
                                 {"$set": {"status": "rejected", "decided_at": now_iso()}})
    return {"ok": True}
