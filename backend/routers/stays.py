"""Stays: student's my-stay view, owner tenant directory, check-out, agreement PDF."""

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response

from lib.authz import current_member, not_found, owner_member
from lib.db import db, atomic
from lib.pdfgen import agreement_pdf
from lib.util import now_iso
from models.nexus import Stay

router = APIRouter()


async def _stay_view(stay: dict) -> dict:
    p = await db.properties.find_one({"id": stay.get("property_id")}, {"_id": 0}) if stay.get("property_id") else None
    owner = await db.users.find_one({"user_id": stay.get("owner_id")}, {"_id": 0}) if stay.get("owner_id") else None
    return {
        **stay,
        "property": {k:v for k,v in (p or {}).items() if k not in ("docs","case_id","review_note")},
        "owner": {"name": (owner or {}).get("full_name", stay.get("owner_name", "Property Owner")),
                  "phone": (owner or {}).get("phone", ""),
                  "email": (owner or {}).get("email", ""),
                  "avatar_url": (owner or {}).get("avatar_url", "")},
    }


@router.get("/student/stay")
async def my_stay(member: dict = Depends(current_member)):
    q = {} if member["role"] == "admin" else {"student_id": member["user_id"]}
    stay = await db.stays.find_one({**q, "status": {"$in": ["active", "notice_given"]}},
                                   {"_id": 0}, sort=[("created_at", -1)])
    if not stay:
        return None
    return await _stay_view(stay)


@router.get("/owner/tenants")
async def owner_tenants(member: dict = Depends(owner_member)):
    q = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    stays = await db.stays.find(q, {"_id": 0}).sort("created_at", -1).to_list(500)
    out = []
    for s in stays:
        p = await db.properties.find_one({"id": s.get("property_id")}, {"_id": 0, "name": 1, "city": 1})
        pending = await db.payments.count_documents({"stay_id": s.get("id"), "status": {"$in": ["pending", "overdue"]}})
        out.append({**s, "property_city": (p or {}).get("city", ""), "pending_dues": pending})
    return out


@router.post("/owner/stays/{stay_id}/checkout")
@atomic
async def checkout_stay(stay_id: str, member: dict = Depends(owner_member)):
    stay = await db.stays.find_one({"id": stay_id}, {"_id": 0})
    if not stay or (member["role"] != "admin" and stay["owner_id"] != member["user_id"]):
        raise not_found()
    if stay["status"] == "checked_out":
        raise HTTPException(status_code=409, detail="Stay already checked out")
    await db.stays.update_one({"id": stay_id},
                              {"$set": {"status": "checked_out", "expected_check_out": now_iso()[:10]}})
    if stay.get("room_id"):
        await db.rooms.update_one({"id": stay["room_id"], "beds_occupied": {"$gt": 0}},
                                  {"$inc": {"beds_occupied": -1}})
    if stay.get("reservation_id"):
        await db.reservations.update_one({"id":stay["reservation_id"]},{"$set":{"status":"checked_out","departed_at":now_iso()}})
        return {"ok":True}
    # close pending dues as waived-out with the stay
    await db.payments.update_many({"stay_id": stay_id, "status": {"$in": ["pending", "overdue"]}},
                                  {"$set": {"status": "waived"}})
    return {"ok": True}


@router.get("/pdf/agreement/{stay_id}")
async def download_agreement(stay_id: str, member: dict = Depends(current_member)):
    stay = await db.stays.find_one({"id": stay_id}, {"_id": 0})
    if not stay:
        raise not_found()
    allowed = member["role"] == "admin" or stay["student_id"] == member["user_id"] or stay["owner_id"] == member["user_id"]
    if not allowed:
        raise not_found()
    p = await db.properties.find_one({"id": stay.get("property_id")}, {"_id": 0})
    owner = await db.users.find_one({"user_id": stay.get("owner_id")}, {"_id": 0})
    pdf = agreement_pdf(stay, p or {}, (owner or {}).get("full_name", "Property Owner"))
    return Response(content=pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="agreement-{stay_id[:8]}.pdf"'})
