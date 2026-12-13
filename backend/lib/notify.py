"""In-app notifications + matching email for verification decisions."""

from html import escape

from lib.db import db
from lib.email import _wrap, send_once
from lib.util import now_iso
from models.nexus import Notification


async def notify(user_id: str, title: str, body: str = "", link: str = "", tone: str = "info") -> None:
    n = Notification(user_id=user_id, title=title, body=body, link=link, tone=tone, created_at=now_iso())
    await db.notifications.insert_one(n.model_dump())


async def notify_admins(title: str, body: str, link: str) -> None:
    admins = await db.users.find({"role": "admin"}, {"_id": 0, "user_id": 1}).to_list(50)
    for a in admins:
        await notify(a["user_id"], title, body, link, "warning")


async def decision_email(user_id: str, key: str, heading: str, paragraphs: list[str], cta: str, path: str) -> None:
    user = await db.users.find_one({"user_id": user_id}, {"_id": 0, "email": 1, "full_name": 1})
    if not user or not user.get("email"):
        return
    name = escape((user.get("full_name") or "there").split()[0])
    body = f"<p>Hi {name},</p>" + "".join(f"<p>{escape(p)}</p>" for p in paragraphs)
    await send_once(key, "verification", user["email"], heading, _wrap(heading, body, cta, path))
