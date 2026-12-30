"""Authenticated reminder endpoint for the deployment scheduler."""

import asyncio
import hmac
import logging
import os
from datetime import date, timedelta

from fastapi import APIRouter, Header, HTTPException, Request

from lib.db import db
from lib.email import rent_reminder_email, send_once
from lib.util import today_iso

router = APIRouter()
logger = logging.getLogger(__name__)
_tasks: set[asyncio.Task] = set()


def _check(authorization: str | None) -> None:
    secret = os.environ.get("WEBHOOK_CRON_SECRET", "")
    token = (authorization or "")[7:] if (authorization or "").startswith("Bearer ") else ""
    if not secret or not token or not hmac.compare_digest(token, secret):
        raise HTTPException(status_code=401, detail="Unauthorized")


async def run_rent_reminders() -> dict:
    """3 days before, on the due date, and 3 days overdue — one email per stage per rent."""
    today = date.fromisoformat(today_iso())
    stages = {(today + timedelta(days=3)).isoformat(): "before", today.isoformat(): "due",
              (today - timedelta(days=3)).isoformat(): "overdue"}
    pays = await db.payments.find({"review_pending":{"$ne":True},"type": "rent", "status": {"$in": ["pending", "overdue"]},
                                   "due_date": {"$in": list(stages)}}, {"_id": 0}).to_list(5000)
    sent = 0
    for p in pays:
        prop=await db.properties.find_one({"id":p.get("property_id")})
        if not (prop or {}).get("rules",{}).get("reminders",True):
            continue
        user = await db.users.find_one({"user_id": p["student_id"]}, {"_id": 0, "email": 1, "full_name": 1})
        if not user or not user.get("email"):
            continue
        stage = stages[p["due_date"]]
        subject, html = rent_reminder_email(stage, p, (user.get("full_name") or "there").split()[0])
        if await send_once(f"rent:{p['id']}:{stage}", "rent_reminder", user["email"], subject, html):
            sent += 1
    logger.info("rent reminders: %s candidates, %s sent", len(pays), sent)
    return {"candidates": len(pays), "sent": sent}


@router.post("/cron/rent-reminders", status_code=202)
async def rent_reminders(request: Request, authorization: str | None = Header(None),
                         x_webhook_id: str | None = Header(None)):
    # Cron endpoints must ack 2xx immediately; enqueue/background the actual work.
    _check(authorization)
    try:
        env = await request.json()
    except Exception:
        env = {}
    run_id = x_webhook_id or (env or {}).get("run_id") or today_iso()
    res = await db.cron_runs.update_one({"run_id": run_id}, {"$setOnInsert": {"run_id": run_id, "job": "rent-reminders"}},
                                        upsert=True)
    if res.upserted_id is None:
        return {"accepted": True, "duplicate": True}
    t = asyncio.create_task(run_rent_reminders())
    _tasks.add(t)
    t.add_done_callback(_tasks.discard)
    return {"accepted": True, "duplicate": False}
