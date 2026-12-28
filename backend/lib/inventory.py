"""Room-derived availability, booking quotes and bed assignment."""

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
        or await db.bookings.find_one({"room_id": r["id"], "status": {"$in": ["new", "invited", "holding"]}})
    ):
        raise HTTPException(409, "Check out residents and resolve pending requests or invitations first.")


async def reserved(property_ids, database=db):
    """Count beds held by invitations and unsettled deposit reservations."""
    from collections import Counter

    pending = await database.bookings.find(
        {"property_id": {"$in": list(property_ids)}, "status": {"$in": ["invited", "holding"]}},
        {"room_id": 1},
    ).to_list(None)
    return Counter(b["room_id"] for b in pending)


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
        if contact and row.get("submitted") and row.get("status") == "holding" and not row["avatar_url"]:
            row["avatar_url"] = "/api/owner/bookings/" + row["id"] + "/submission/photo"
        if contact:
            row["phone"] = person.get("phone", "")
    return by_id
