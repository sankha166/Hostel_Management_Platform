from collections import Counter
from fastapi import HTTPException

from lib.db import db
from lib.util import now_iso


def live():
    return {"$or": [{"status": "held", "expires": {"$gt": now_iso()}}, {"status": "reserved"}]}


async def remaining(rooms):
    if not rooms:
        return
    rows = await db.reservations.find({**live(), "room_id": {"$in": list({r["id"] for r in rooms})}}).to_list(
        None
    )
    counts = Counter(x["room_id"] for x in rows)
    for r in rooms:
        r["beds_left"] = max(0, r["beds_total"] - r.get("beds_occupied", 0) - counts[r["id"]])


async def unlocked(**where):
    if await db.reservations.find_one({**live(), **where}):
        raise HTTPException(409, "Resolve existing holds or reservations first.")
