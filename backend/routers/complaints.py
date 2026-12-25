"""Complaints: keyword classification + priority + SLA (Phase-1 intelligence)."""

from datetime import datetime, timedelta, timezone

import asyncio
import uuid

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response

from lib.authz import current_member, not_found, owner_member
from lib.db import db
from lib.notify import notify
from lib.storage import APP_NAME, get_object, put_object
from lib.util import now_iso, today_iso
from models.nexus import Complaint, ComplaintIn, ComplaintUpdate, PhotoUpload

router = APIRouter()

KEYWORDS: dict[str, list[str]] = {
    "plumbing": ["leak", "water", "tap", "flush", "drain", "pipe", "bathroom", "geyser"],
    "electrical": ["light", "fan", "switch", "power", "electricity", "wiring", "bulb", "socket"],
    "cleaning": ["dirty", "clean", "dust", "mop", "hygiene", "smell", "garbage"],
    "furniture": ["bed", "table", "chair", "cupboard", "mattress", "broken", "wardrobe"],
    "wifi": ["internet", "wifi", "network", "slow", "connection", "router"],
    "security": ["lock", "key", "door", "theft", "security", "camera"],
    "food": ["food", "mess", "meal", "cooking", "kitchen", "rotten", "hygienic food"],
}
CRITICAL_WORDS = ["fire", "smoke", "spark", "shock", "flood", "gas"]
HIGH_WORDS = ["urgent", "immediately", "leaking", "no water", "no power", "emergency", "broken"]
SLA_HOURS = {"critical": 4, "high": 24, "medium": 48, "low": 72}


def classify(text: str) -> tuple[str, str]:
    t = text.lower()
    if any(w in t for w in CRITICAL_WORDS):
        cat_scores = {c: sum(1 for kw in kws if kw in t) for c, kws in KEYWORDS.items()}
        cat = max(cat_scores, key=lambda k: cat_scores[k]) if max(cat_scores.values()) > 0 else "other"
        return cat, "critical"
    if any(w in t for w in HIGH_WORDS):
        cat_scores = {c: sum(1 for kw in kws if kw in t) for c, kws in KEYWORDS.items()}
        cat = max(cat_scores, key=lambda k: cat_scores[k]) if max(cat_scores.values()) > 0 else "other"
        return cat, "high"
    scores = {c: sum(1 for kw in kws if kw in t) for c, kws in KEYWORDS.items()}
    best = max(scores, key=lambda k: scores[k])
    if scores[best] == 0:
        return "other", "medium"
    return best, "medium"


def _sla_deadline(hours: int) -> str:
    return (datetime.now(timezone.utc) + timedelta(hours=hours)).isoformat()


async def _resolve_property(member: dict) -> tuple[str, str, str]:
    """(property_id, property_name, owner_id) for the reporter's active stay."""
    stay = await db.stays.find_one(
        {"student_id": member["user_id"], "status": {"$in": ["active", "notice_given"]}},
        {"_id": 0}, sort=[("created_at", -1)])
    if not stay:
        raise HTTPException(status_code=409, detail="No active stay — reports need an active accommodation")
    return stay["property_id"], stay.get("property_name", ""), stay["owner_id"]


@router.post("/student/complaints", response_model=Complaint)
async def create_complaint(body: ComplaintIn, member: dict = Depends(current_member)):
    if member["role"] != "student":
        raise HTTPException(status_code=403, detail="Students only")
    property_id, property_name, owner_id = await _resolve_property(member)
    text = f"{body.title} {body.description}"
    category, priority = classify(text)
    if body.category and body.category != "auto":
        category = body.category
        priority = priority if priority in ("critical", "high") else "medium"
    sla = SLA_HOURS[priority]
    photo_ids = list(dict.fromkeys(body.photo_ids))[:3]
    if photo_ids:  # only the reporter's own, not-yet-attached uploads
        n = await db.files.count_documents({"id": {"$in": photo_ids}, "uploader_id": member["user_id"],
                                            "complaint_id": None, "is_deleted": False})
        if n != len(photo_ids):
            raise HTTPException(status_code=422, detail="Invalid photo attachment")
    complaint = Complaint(
        property_id=property_id, property_name=property_name, owner_id=owner_id,
        student_id=member["user_id"], student_name=member.get("full_name") or "Student",
        category=category, title=body.title, description=body.description,
        priority=priority, sla_hours=sla, sla_deadline=_sla_deadline(sla), photo_ids=photo_ids,
        created_at=now_iso(), updated_at=now_iso(),
    )
    await db.complaints.insert_one(complaint.model_dump())
    if photo_ids:
        await db.files.update_many({"id": {"$in": photo_ids}}, {"$set": {"complaint_id": complaint.id}})
    await notify(owner_id, "New maintenance request", f"{complaint.student_name} · {complaint.title}",
                 f"/owner/properties/{property_id}?tab=report", "warning")
    return complaint


@router.get("/student/complaints")
async def my_complaints(member: dict = Depends(current_member)):
    q = {} if member["role"] == "admin" else {"student_id": member["user_id"]}
    docs = await db.complaints.find(q, {"_id": 0}).sort("created_at", -1).to_list(200)
    for c in docs:
        c["sla_breached"] = bool(c.get("sla_deadline") and c["sla_deadline"] < now_iso()
                                 and c["status"] in ("open", "in_progress"))
    return docs


@router.get("/owner/complaints")
async def owner_complaints(property_id: str | None = None, member: dict = Depends(owner_member)):
    q: dict = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    if property_id:
        q["property_id"] = property_id
    docs = await db.complaints.find(q, {"_id": 0}).sort("created_at", -1).to_list(500)
    for c in docs:
        c["sla_breached"] = bool(c.get("sla_deadline") and c["sla_deadline"] < now_iso()
                                 and c["status"] in ("open", "in_progress"))
    return docs


@router.patch("/owner/complaints/{complaint_id}", response_model=Complaint)
async def update_complaint(complaint_id: str, body: ComplaintUpdate, member: dict = Depends(owner_member)):
    c = await db.complaints.find_one({"id": complaint_id}, {"_id": 0})
    if not c or (member["role"] != "admin" and c["owner_id"] != member["user_id"]):
        raise not_found()
    changes: dict = {"updated_at": now_iso()}
    if body.status:
        if body.status in ("resolved", "closed") and not (body.resolution_notes or c.get("resolution_notes")):
            raise HTTPException(status_code=422, detail="resolution_notes required to resolve/close")
        changes["status"] = body.status
    if body.resolution_notes is not None:
        changes["resolution_notes"] = body.resolution_notes
    await db.complaints.update_one({"id": complaint_id}, {"$set": changes})
    doc = await db.complaints.find_one({"id": complaint_id}, {"_id": 0})
    return Complaint(**doc)


# ---- issue photos (Emergent object storage) ---------------------------------

PHOTO_TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
MAX_PHOTO_BYTES = 5 * 1024 * 1024


@router.post("/student/complaints/photos", response_model=PhotoUpload)
async def upload_photo(file: UploadFile = File(...), member: dict = Depends(current_member)):
    if member["role"] != "student":
        raise HTTPException(status_code=403, detail="Students only")
    ext = PHOTO_TYPES.get(file.content_type or "")
    if not ext:
        raise HTTPException(status_code=415, detail="Photos must be JPG, PNG or WEBP")
    data = await file.read()
    if len(data) > MAX_PHOTO_BYTES:
        raise HTTPException(status_code=413, detail="Photo must be under 5 MB")
    fid = str(uuid.uuid4())
    path = f"{APP_NAME}/complaints/{member['user_id']}/{fid}.{ext}"
    try:
        res = await asyncio.to_thread(put_object, path, data, file.content_type)
    except Exception:
        raise HTTPException(status_code=502, detail="Photo upload failed — please try again")
    await db.files.insert_one({"id": fid, "storage_path": res.get("path", path), "uploader_id": member["user_id"],
                               "complaint_id": None, "content_type": file.content_type, "size": len(data),
                               "original_filename": file.filename, "is_deleted": False, "created_at": now_iso()})
    return PhotoUpload(id=fid, content_type=file.content_type, size=len(data))


@router.get("/complaints/photos/{file_id}")
async def get_photo(file_id: str, member: dict = Depends(current_member)):
    f = await db.files.find_one({"id": file_id, "is_deleted": False}, {"_id": 0})
    if not f:
        raise not_found()
    allowed = member["role"] == "admin" or f["uploader_id"] == member["user_id"]
    if not allowed and f.get("complaint_id"):
        c = await db.complaints.find_one({"id": f["complaint_id"]}, {"_id": 0, "owner_id": 1})
        allowed = bool(c and c["owner_id"] == member["user_id"])
    if not allowed:
        raise not_found()
    try:
        data, ctype = await asyncio.to_thread(get_object, f["storage_path"])
    except Exception:
        raise HTTPException(status_code=502, detail="Photo unavailable")
    return Response(content=data, media_type=f.get("content_type") or ctype,
                    headers={"Cache-Control": "private, max-age=3600"})
