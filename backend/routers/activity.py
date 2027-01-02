"""Daily dashboard facts. A change to the selected date never changes records."""

import os
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends
from lib.authz import current_member, not_found
from lib.db import db
from lib.util import today

router = APIRouter()
# 90 days of rewind, plus the current and previous 90-day comparison windows.
HISTORY = 270


def business_date(value, zone):
    if not value:
        return None
    try:
        if len(value) == 10:
            return date.fromisoformat(value)
        timestamp = datetime.fromisoformat(value)
        if timestamp.tzinfo is None:
            timestamp = timestamp.replace(tzinfo=timezone.utc)
        return timestamp.astimezone(zone).date()
    except (TypeError, ValueError):
        return None


@router.get("/dashboard/activity")
async def dashboard_activity(property_id: str | None = None, member: dict = Depends(current_member)):
    role, uid = member["role"], member["user_id"]
    if role not in ("student", "owner", "admin"):
        raise not_found()
    scope = {} if role == "admin" else {("student_id" if role == "student" else "owner_id"): uid}
    prop = None
    if property_id:
        prop = None if role == "student" else await db.properties.find_one({"id": property_id, **scope}, {"id": 1, "name": 1})
        if not prop:
            raise not_found()
        scope["property_id"] = property_id

    end = today()
    start = end - timedelta(days=HISTORY - 1)
    zone = ZoneInfo(os.getenv("APP_TZ", "UTC"))
    days = {
        d: dict(
            date=d.isoformat(), rent=0, bills=0, deposits=0, payments=0, reports=0, bookings=0, checkins=0
        )
        for d in (start + timedelta(days=i) for i in range(HISTORY))
    }

    # Include the adjacent UTC day for events close to local midnight. Exact timestamps
    # are grouped into calendar dates only after conversion to the business timezone.
    since = (start - timedelta(days=1)).isoformat()
    counts = {"bookings": "bookings", "complaints": "reports", "stays": "checkins"}
    rows = await db.activity_rows(scope, since, admissions=role != "student")
    for collection, stamp, kind, count, paise in rows:
        day = business_date(stamp, zone)
        if day not in days:
            continue
        if collection == "payments":
            key = {"rent": "rent", "deposit": "deposits"}.get(kind, "bills")
            days[day][key] += int(paise)
            days[day]["payments"] += count
        else:
            days[day][counts[collection]] += count
    return {"property_name": prop.get("name") if prop else None, "today": end.isoformat(), "days": list(days.values())}
