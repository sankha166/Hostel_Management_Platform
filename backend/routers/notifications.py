"""In-app notifications (bell)."""

from collections import Counter
from urllib.parse import parse_qs, urlsplit

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from lib.authz import current_member, not_found
from lib.db import db
from models.nexus import Notification

router = APIRouter()


class NotificationList(BaseModel):
    unread: int
    items: list[Notification]
    stay_counts: dict[str, int] | None = None


@router.get("/notifications", response_model=NotificationList)
async def my_notifications(member: dict = Depends(current_member)):
    q = {"user_id": member["user_id"]}
    items = await db.notifications.find(q, {"_id": 0}).sort([("read", 1), ("created_at", -1)]).to_list(30)
    # Unread items are first. Only fetch more when the visible 30 might truncate a tab.
    unseen = [n for n in items if not n.get("read")]
    counts = None
    if len(unseen) == 30:
        unseen = await db.notifications.find({**q, "read": False}, {"link": 1}).to_list(None)
        counts = Counter()
        for n in unseen:
            url = urlsplit(n.get("link") or "")
            if url.path.rstrip("/") == "/student/stay":
                tab = parse_qs(url.query).get("tab", ["overview"])[0]
                counts[tab if tab in {"rent","bills","agreement","report"} else "overview"] += 1
    return NotificationList(unread=len(unseen), stay_counts=counts, items=[Notification(**i) for i in items])


@router.post("/notifications/read-all")
async def read_all(member: dict = Depends(current_member)):
    await db.notifications.update_many({"user_id": member["user_id"], "read": False}, {"$set": {"read": True}})
    return {"ok": True}


@router.post("/notifications/{nid}/read")
async def read_notification(nid: str, member: dict = Depends(current_member)):
    result = await db.notifications.update_one(
        {"id": nid, "user_id": member["user_id"]}, {"$set": {"read": True}}
    )
    if not result.matched_count:
        raise not_found()
    return {"ok": True}
