"""Room-derived availability, booking quotes and bed assignment."""

from collections import Counter

from fastapi import HTTPException
from lib.db import db
from lib.util import today_iso


def category(r):
    return r.get("label") if r.get("room_type") == "custom" and r.get("label") else r["room_type"]


def quote(p, r):
    rules = p.get("rules", {})
    key = category(r)
    fee = rules.get("deposits", {}).get(key, 0)
    offers = rules.get("offers", {})
    offer = offers.get(key)
    if not offer or not offer["start"] <= today_iso() <= offer["end"]:
        offer = offers.get("*")
    discount = 0
    if offer and offer["start"] <= today_iso() <= offer["end"]:
        discount = offer["percent"]
    target = (offer or {}).get("target", "rent")
    if target == "deposit" and not fee:
        discount = 0
    factor = (100 - discount) / 100
    rent = max(0.01, round(r["rent_amount"] * (factor if target == "rent" else 1), 2))
    if target == "deposit" and fee:
        fee = max(0.01, round(fee * factor, 2))
    return dict(
        rent_amount=rent,
        deposit_amount=round(fee, 2),
        discount=discount,
        discount_target=target,
    )


def bed_map(room, stays):
    active = [s for s in stays if s.get("room_id") == room["id"] and s["status"] != "checked_out"]
    used = {s["bed"]: s["id"] for s in active if s.get("bed")}
    for s in sorted(active, key=lambda x: x["id"]):
        if not s.get("bed"):
            used[next(i for i in range(1, len(active) + 2) if i not in used)] = s["id"]
    for _ in range(room["beds_occupied"] - len(used)):
        used[next(i for i in range(1, len(used) + 2) if i not in used)] = "reserved"
    return used


async def sync_rooms(pid):
    rooms = await db.rooms.find({"property_id": pid}).to_list(None)
    # A price, inventory or maintenance change must not strand an accepted offer.
    await reserved([pid], rooms=rooms, validate=True)
    groups = {}
    for r in rooms:
        key = (category(r), r["beds_total"], r["rent_amount"])
        group = groups.setdefault(
            key,
            dict(
                room_type=r["room_type"],
                label=r.get("label", ""),
                beds_per_room=r["beds_total"],
                rooms_count=0,
                price=r["rent_amount"],
            ),
        )
        group["rooms_count"] += 1
    await db.properties.update_one(
        {"id": pid},
        {
            "$set": {
                "room_configs": list(groups.values()),
                "base_price": min((r["rent_amount"] for r in rooms if r["status"] == "active"), default=0),
            }
        },
    )


async def require_empty(r):
    if (
        r["beds_occupied"]
        or await db.stays.find_one({"room_id": r["id"], "status": {"$ne": "checked_out"}})
        or await db.bookings.find_one({"room_id": r["id"], "status": {"$in": OPEN_BOOKINGS}})
    ):
        raise HTTPException(409, "Check out residents and resolve pending requests or invitations first.")


RESERVATIONS = ["invited", "accepted", "holding"]
OPEN_BOOKINGS = ["new", *RESERVATIONS]


def group_for(room):
    """An offer guarantees a category, capacity and rate, never a room number."""
    return dict(room_type=room["room_type"], label=category(room),
                beds_total=room["beds_total"], rent_amount=room["rent_amount"])


def group_key(pid, group):
    return (pid, group["room_type"], group["label"], group["beds_total"], group["rent_amount"])


def floating_holds(pending):
    return Counter(group_key(b["property_id"], b["room_group"]) for b in pending
                   if b.get("room_group") and not b.get("room_id") and b["status"] in ("accepted", "holding"))


def count_holds(pending, rooms, validate=False):
    """Distribute capacity for listing totals only. The owner can still choose any free bed."""
    counts = Counter(b["room_id"] for b in pending if b.get("room_id") and b["status"] in RESERVATIONS)
    floating = floating_holds(pending)
    if floating:
        for room in sorted(rooms, key=lambda r: r["id"]):
            if room.get("status") != "active":
                continue
            key = group_key(room["property_id"], group_for(room))
            free = max(0, room["beds_total"] - room.get("beds_occupied", 0) - counts[room["id"]])
            taken = min(free, floating[key])
            if taken:
                counts[room["id"]] += taken
                floating[key] -= taken
        if validate and any(floating.values()):
            raise HTTPException(409, "This change would remove capacity promised to an accepted student. Allocate first.")
    return counts


async def reserved(property_ids, database=db, rooms=None, validate=False):
    ids = list(property_ids)
    pending = await database.bookings.find(
        {"property_id": {"$in": ids}, "status": {"$in": RESERVATIONS}},
        {"room_id": 1, "property_id": 1, "status": 1, "room_group": 1},
    ).to_list(None)
    if rooms is None and floating_holds(pending):
        rooms = await database.rooms.find({"property_id": {"$in": ids}, "status": "active"}).to_list(None)
    return count_holds(pending, rooms or [], validate)


def needs_allocation(booking):
    return not booking.get("survey_pending") and (
        booking["status"] == "accepted" or (booking["status"] == "holding" and bool(booking.get("deposit_paid")))
    )


async def attach_students(rows, contact=False):
    ids = list({x["student_id"] for x in rows if x.get("student_id")})
    if not ids:
        return {}
    people = await db.users.find(
        {"user_id": {"$in": ids}}, {"user_id": 1, "avatar_url": 1, "phone": 1}
    ).to_list(None)
    by_id = {u["user_id"]: u for u in people}
    for row in rows:
        person = by_id.get(row.get("student_id"), {})
        row["avatar_url"] = person.get("avatar_url", "")
        if contact and row.get("submitted") and row.get("status") in ("holding", "accepted") and not row["avatar_url"]:
            row["avatar_url"] = "/api/owner/bookings/" + row["id"] + "/submission/photo"
        if contact:
            row["phone"] = person.get("phone", "")
    return by_id
