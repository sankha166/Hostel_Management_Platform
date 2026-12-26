"""Stays: student's my-stay view, owner tenant directory, check-out, agreement PDF."""

from decimal import Decimal, ROUND_HALF_UP
from typing import Literal
from starlette.concurrency import run_in_threadpool
from lib.payment_docs import MAX_ENCODED, decode_upload, normalize_document, save_attachment
from lib.notify import notify
from models.nexus import new_id
from routers.admission import show_file
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response

from lib.authz import current_member, not_found, owner_member
from lib.db import db
from lib.pdfgen import agreement_pdf
from lib.util import now_iso, today_iso
from pydantic import BaseModel, Field

router = APIRouter()


async def _stay_view(stay: dict) -> dict:
    p = (
        await db.properties.find_one({"id": stay.get("property_id")}, {"_id": 0})
        if stay.get("property_id")
        else None
    )
    owner = (
        await db.users.find_one({"user_id": stay.get("owner_id")}, {"_id": 0})
        if stay.get("owner_id")
        else None
    )
    roommates = []
    if stay.get("room_id"):
        others = await db.stays.find(
            {
                "room_id": stay["room_id"],
                "property_id": stay["property_id"],
                "student_id": {"$ne": stay["student_id"]},
                "status": {"$in": ["active", "notice_given"]},
            }
        ).to_list(None)
        for other in others:
            person = other.get("resident") or {}
            roommates.append(
                {
                    "name": other.get("student_name", "Resident"),
                    "bed": other.get("bed"),
                    "college": person.get("college", ""),
                    "course": person.get("course", ""),
                }
            )
    return {
        **stay,
        "roommates": roommates,
        "business_date": today_iso(),
        "property": {
            **{k: v for k, v in (p or {}).items() if k not in ("rules", "docs")},
            "house_rules": (p or {}).get("rules", {}).get("house_rules", []),
        },
        "owner": {
            "name": (owner or {}).get("full_name", stay.get("owner_name", "Property Owner")),
            "phone": (owner or {}).get("phone", ""),
            "email": (owner or {}).get("email", ""),
            "avatar_url": (owner or {}).get("avatar_url", ""),
        },
    }


@router.get("/student/stay")
async def my_stay(member: dict = Depends(current_member)):
    q = {} if member["role"] == "admin" else {"student_id": member["user_id"]}
    stay = await db.stays.find_one(
        {**q, "status": {"$in": ["active", "notice_given"]}}, {"_id": 0}, sort=[("created_at", -1)]
    )
    if not stay:
        return None
    return await _stay_view(stay)


@router.get("/owner/tenants")
async def owner_tenants(property_id: str | None = None, member: dict = Depends(owner_member)):
    q = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    if property_id:
        q.update(property_id=property_id, status={"$ne": "checked_out"})
    stays = await db.stays.find(q, {"_id": 0}).sort("created_at", -1).to_list(None if property_id else 500)
    for row in stays:
        row["business_date"] = today_iso()
    if property_id:
        from collections import Counter

        p = await db.properties.find_one({"id": property_id}, {"city": 1})
        pending = Counter(
            x["stay_id"]
            for x in await db.payments.find(
                {**q, "status": {"$in": ["pending", "overdue"]}}, {"stay_id": 1}
            ).to_list(None)
            if x.get("stay_id")
        )
        missing = [x["student_id"] for x in stays]
        users = (
            {
                u["user_id"]: u
                for u in await db.users.find(
                    {"user_id": {"$in": missing}},
                    {
                        "user_id": 1,
                        "full_name": 1,
                        "phone": 1,
                        "email": 1,
                        "avatar_url": 1,
                        "college": 1,
                        "course": 1,
                        "city": 1,
                        "guardian_name": 1,
                        "guardian_phone": 1,
                    },
                ).to_list(None)
            }
            if missing
            else {}
        )
        return [
            {
                **s,
                "resident": {
                    **users.get(s["student_id"], {}),
                    **{k: v for k, v in (s.get("resident") or {}).items() if v},
                    "avatar_url": users.get(s["student_id"], {}).get("avatar_url")
                    or (s.get("resident") or {}).get("avatar_url", ""),
                },
                "property_city": (p or {}).get("city", ""),
                "pending_dues": pending[s["id"]],
            }
            for s in stays
        ]
    out = []
    for s in stays:
        p = await db.properties.find_one({"id": s.get("property_id")}, {"_id": 0, "name": 1, "city": 1})
        pending = await db.payments.count_documents(
            {"stay_id": s.get("id"), "status": {"$in": ["pending", "overdue"]}}
        )
        resident = (
            s.get("resident")
            or await db.users.find_one(
                {"user_id": s["student_id"]}, {"phone": 1, "email": 1, "full_name": 1, "avatar_url": 1}
            )
            or {}
        )
        out.append(
            {**s, "resident": resident, "property_city": (p or {}).get("city", ""), "pending_dues": pending}
        )
    return out


@router.get("/owner/properties/{pid}/tenant-profile/{student_id}")
async def tenant_profile(pid: str, student_id: str, member: dict = Depends(owner_member)):
    from routers.properties import _own_property

    prop = await _own_property(member, pid)
    scope = {"property_id": pid, "student_id": student_id}
    if member["role"] != "admin":
        scope["owner_id"] = member["user_id"]
    stays = await db.stays.find(scope, {"_id": 0}).sort("created_at", -1).to_list(None)
    bookings = await db.bookings.find(scope, {"_id": 0}).sort("created_at", -1).to_list(None)
    payments = await db.payments.find(scope, {"_id": 0, "template": 0}).sort("due_date", -1).to_list(None)
    reports = await db.complaints.find(scope, {"_id": 0}).sort("created_at", -1).to_list(None)
    if not (stays or bookings or payments or reports):
        raise not_found()
    fields = ("full_name", "email", "phone", "avatar_url", "college", "course", "city")
    if not stays and not any(b.get("source") != "owner" or b.get("submitted") for b in bookings):
        fields = ("full_name", "email")
    for stay in stays:
        stay["business_date"] = today_iso()
    if any(s["status"] != "checked_out" for s in stays):
        fields += ("guardian_name", "guardian_phone")
    user = await db.users.find_one({"user_id": student_id}, {"_id": 0, **{k: 1 for k in fields}}) or {}
    record = stays[0] if stays else bookings[0] if bookings else payments[0] if payments else reports[0]
    snapshot = record.get("resident") or {}
    resident = {k: user.get(k) or snapshot.get(k) or "" for k in fields}
    submitted = next(
        (
            b
            for b in bookings
            if b.get("submitted")
            and (
                b["status"] == "holding"
                or any(s["id"] == b.get("stay_id") and s["status"] != "checked_out" for s in stays)
            )
        ),
        None,
    )
    if submitted and member["role"] == "owner":
        data = await db.booking_submissions.find_one({"id": submitted["id"]})
        if data:
            resident.update(
                {
                    k: v
                    for k, v in data["profile"].items()
                    if k in fields or k in ("guardian_name", "guardian_phone")
                }
            )
            resident["avatar_url"] = "/api/owner/bookings/" + submitted["id"] + "/submission/photo"
    resident["full_name"] = resident["full_name"] or record.get("student_name", "")
    resident["email"] = resident["email"] or record.get("student_email", "")
    resident["phone"] = resident.get("phone") or record.get("phone", "")
    return {
        "resident": resident,
        "property_name": prop.get("name", record.get("property_name", "")),
        "stays": stays,
        "bookings": bookings,
        "payments": payments,
        "reports": reports,
    }


@router.post("/owner/stays/{stay_id}/checkout")
async def checkout_stay(stay_id: str, member: dict = Depends(owner_member)):
    original = await db.stays.find_one({"id": stay_id})
    if not original:
        raise not_found()
    async with db.atomic(original["property_id"]):
        stay = await db.stays.find_one({"id": stay_id}, {"_id": 0})
        if not stay or (member["role"] != "admin" and stay["owner_id"] != member["user_id"]):
            raise not_found()
        if stay["status"] == "checked_out":
            raise HTTPException(status_code=409, detail="Stay already checked out")
        if await db.payments.find_one({"stay_id": stay_id, "status": {"$in": ["pending", "overdue"]}}):
            raise HTTPException(409, "Settle pending charges before checkout.")
        await db.stays.update_one(
            {"id": stay_id}, {"$set": {"status": "checked_out", "expected_check_out": today_iso()}}
        )
        if stay.get("room_id"):
            await db.rooms.update_one(
                {"id": stay["room_id"], "beds_occupied": {"$gt": 0}}, {"$inc": {"beds_occupied": -1}}
            )
        return {"ok": True}


@router.get("/pdf/agreement/{stay_id}")
async def download_agreement(stay_id: str, member: dict = Depends(current_member)):
    stay = await db.stays.find_one({"id": stay_id}, {"_id": 0})
    if not stay:
        raise not_found()
    allowed = (
        member["role"] == "admin"
        or stay["student_id"] == member["user_id"]
        or stay["owner_id"] == member["user_id"]
    )
    if not allowed:
        raise not_found()
    p = await db.properties.find_one({"id": stay.get("property_id")}, {"_id": 0})
    owner = await db.users.find_one({"user_id": stay.get("owner_id")}, {"_id": 0})
    pdf = agreement_pdf(
        stay, stay.get("location") or p or {}, (owner or {}).get("full_name", "Property Owner")
    )
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="agreement-{stay_id[:8]}.pdf"'},
    )


class Signature(BaseModel):
    name: str = Field(min_length=1, max_length=120)


@router.post("/student/stays/{sid}/sign")
async def sign_agreement(sid: str, body: Signature, member: dict = Depends(current_member)):
    if not body.name.strip() or body.name.strip().casefold() != member["full_name"].strip().casefold():
        raise HTTPException(422, "Sign with your registered name")
    result = await db.stays.update_one(
        {
            "id": sid,
            "student_id": member["user_id"],
            "status": "active",
            "$or": [{"agreement_signed": None}, {"agreement_signed": {"$exists": False}}],
        },
        {"$set": {"agreement_signed": now_iso(), "signature": body.name.strip()}},
    )
    if not result.modified_count:
        raise HTTPException(409, "Agreement unavailable or already signed")
    return {"ok": True}


class Increase(BaseModel):
    mode: Literal["percent", "amount"]
    value: Decimal = Field(gt=0, le=10000000, decimal_places=2)
    expected_rent: Decimal = Field(ge=0, le=10000000)
    note: str = Field(default="", max_length=1000)
    attachment: str = Field(default="", max_length=MAX_ENCODED)


@router.post("/owner/stays/{sid}/increases")
async def increase(sid: str, body: Increase, member: dict = Depends(owner_member)):
    scope = {"id": sid, "owner_id": member["user_id"], "status": "active"}
    initial = await db.stays.find_one(scope)
    if not initial:
        raise not_found()
    if body.mode == "percent" and body.value > 100:
        raise HTTPException(422, "Enter a percentage up to 100")
    document = (
        await run_in_threadpool(normalize_document, decode_upload(body.attachment), as_pdf=True)
        if body.attachment
        else None
    )
    async with db.atomic(initial["property_id"]):
        s = await db.stays.find_one(scope)
        if not s or Decimal(str(s["rent_amount"])) != body.expected_rent:
            raise HTTPException(409, "Stay or rent changed. Reopen the profile before increasing rent.")
        old = body.expected_rent
        change = body.value if body.mode == "amount" else old * body.value / 100
        new = (old + change).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if new <= old or new > 10000000:
            raise HTTPException(422, "Check the new monthly rent")
        entry = {
            "id": new_id(),
            "previous": float(old),
            "rent": float(new),
            "mode": body.mode,
            "value": float(body.value),
            "note": body.note.strip(),
            "at": now_iso(),
            "document": bool(document),
        }
        if document:
            await db.rent_documents.insert_one(
                {"id": entry["id"], "stay_id": sid, "file": await save_attachment(db, document)}
            )
        await db.stays.update_one(
            scope,
            {
                "$set": {
                    "rent_amount": float(new),
                    "original_rent": s.get("original_rent", float(old)),
                    "increases": [*s.get("increases", []), entry],
                }
            },
        )
        await notify(
            s["student_id"],
            "Monthly rent updated",
            f"₹{old:,.2f} to ₹{new:,.2f} from the next unbilled rent period.",
            "/student/stay?tab=rent",
        )
        return entry


@router.get("/stays/{sid}/increases/{increment}/document")
async def increase_document(sid: str, increment: str, member: dict = Depends(current_member)):
    s = await db.stays.find_one({"id": sid})
    if not s or member["user_id"] not in (s["owner_id"], s["student_id"]):
        raise not_found()
    doc = await db.rent_documents.find_one({"id": increment, "stay_id": sid})
    return await show_file((doc or {}).get("file"))
