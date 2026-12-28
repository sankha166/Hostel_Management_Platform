"""Complaints: keyword classification + priority + SLA (Phase-1 intelligence)."""

from datetime import datetime, timedelta, timezone

import logging
import asyncio
import uuid

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response

from lib.authz import current_member, not_found, owner_member
from lib.db import db
from lib.notify import notify
from lib.owner_files import IMAGE_TYPES, read_owner_file, detect_content_type
from lib.payment_docs import MAX_UPLOAD, normalize_document
from lib.util import now_iso
from models.nexus import Complaint, ComplaintIn, ComplaintUpdate, PhotoUpload

router = APIRouter()
logger = logging.getLogger(__name__)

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
        {"_id": 0},
        sort=[("created_at", -1)],
    )
    if not stay:
        raise HTTPException(status_code=409, detail="No active stay — reports need an active accommodation")
    return stay["property_id"], stay.get("property_name", ""), stay["owner_id"]


@router.post("/student/complaints", response_model=Complaint)
async def create_complaint(body: ComplaintIn, member: dict = Depends(current_member)):
    if member["role"] != "student":
        raise HTTPException(status_code=403, detail="Students only")
    if not body.title.strip():
        raise HTTPException(422, "Add a short title")
    # Serialize submissions so an upload cannot be attached to two different reports.
    async with db.atomic("report:" + member["user_id"]):
        return await submit_report(body, member)


async def submit_report(body, member):
    property_id, property_name, owner_id = await _resolve_property(member)
    text = f"{body.title} {body.description}"
    category, priority = classify(text)
    if body.category and body.category != "auto":
        category = body.category
        priority = priority if priority in ("critical", "high") else "medium"
    sla = SLA_HOURS[priority]
    photo_ids = list(dict.fromkeys(body.photo_ids))[:3]
    if photo_ids:
        photos = await db.files.find(
            {
                "id": {"$in": photo_ids},
                "is_deleted": False,
                "uploader_id": member["user_id"],
                "complaint_id": None,
            }
        ).to_list(None)
        if len(photos) != len(photo_ids) or any(
            not is_report_photo(f) or f.get("property_id", property_id) != property_id for f in photos
        ):
            raise HTTPException(422, "Remove unavailable photos and upload them again.")
    complaint = Complaint(
        property_id=property_id,
        property_name=property_name,
        owner_id=owner_id,
        student_id=member["user_id"],
        student_name=member.get("full_name") or "Student",
        category=category,
        title=body.title,
        description=body.description,
        priority=priority,
        sla_hours=sla,
        sla_deadline=_sla_deadline(sla),
        photo_ids=photo_ids,
        created_at=now_iso(),
        updated_at=now_iso(),
    )
    await db.complaints.insert_one(complaint.model_dump())
    if photo_ids:
        await db.files.update_many({"id": {"$in": photo_ids}}, {"$set": {"complaint_id": complaint.id}})
    await notify(
        owner_id,
        "New maintenance request",
        f"{complaint.student_name} · {complaint.title}",
        f"/owner/properties/{property_id}?tab=report",
        "warning",
    )
    return complaint


@router.get("/student/complaints")
async def my_complaints(member: dict = Depends(current_member)):
    q = {} if member["role"] == "admin" else {"student_id": member["user_id"]}
    docs = await db.complaints.find(q, {"_id": 0}).sort("created_at", -1).to_list(200)
    for c in docs:
        c["sla_breached"] = bool(
            c.get("sla_deadline") and c["sla_deadline"] < now_iso() and c["status"] in ("open", "in_progress")
        )
    return docs


@router.get("/owner/complaints")
async def owner_complaints(property_id: str | None = None, member: dict = Depends(owner_member)):
    q: dict = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    if property_id:
        q["property_id"] = property_id
    docs = await db.complaints.find(q, {"_id": 0}).sort("created_at", -1).to_list(500)
    for c in docs:
        c["sla_breached"] = bool(
            c.get("sla_deadline") and c["sla_deadline"] < now_iso() and c["status"] in ("open", "in_progress")
        )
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
    if any(changes[k] != c.get(k) for k in changes if k != "updated_at"):
        await notify(c["student_id"], "Maintenance report updated",
                     f"{doc['title']} · {doc['status'].replace('_', ' ')}", "/student/stay?tab=report",
                     "success" if doc["status"] in ("resolved", "closed") else "info")
    return Complaint(**doc)


def is_report_photo(record):
    # Only legacy complaint uploads lacked a purpose and carried a complaint_id field.
    return record.get("purpose") == "complaint_photo" or (
        "purpose" not in record
        and "complaint_id" in record
        and record.get("content_type") in IMAGE_TYPES
        and bool(record.get("storage_path"))
    )


@router.post("/student/complaints/photos", response_model=PhotoUpload)
async def upload_photo(file: UploadFile = File(...), member: dict = Depends(current_member)):
    if member["role"] != "student":
        raise HTTPException(403, "Students only")
    property_id, _, _ = await _resolve_property(member)
    raw = await file.read(MAX_UPLOAD + 1)
    if len(raw) > MAX_UPLOAD:
        raise HTTPException(413, "Choose a photo up to 5 MB")
    if detect_content_type(raw) not in IMAGE_TYPES:
        raise HTTPException(415, "Choose a JPG, PNG or WebP photo")
    try:
        content, mime = await asyncio.to_thread(normalize_document, raw, as_pdf=False)
    except HTTPException as error:
        raise HTTPException(422, "Choose a readable, still photo of up to 20 megapixels") from error
    fid = str(uuid.uuid4())
    metadata = {
        "id": fid,
        "purpose": "complaint_photo",
        "property_id": property_id,
        "uploader_id": member["user_id"],
        "complaint_id": None,
        "is_deleted": False,
        "storage_backend": "postgres",
        "storage_path": fid,
        "content_type": mime,
        "size": len(content),
        "created_at": now_iso(),
    }
    try:
        # Existing PostgreSQL file store writes bytes and permissions in one transaction.
        await db.store_owner_file(metadata, content)
    except Exception as exc:
        logger.exception("Cannot store maintenance photo %s", fid)
        raise HTTPException(
            503, "Photo storage is unavailable. Retry or submit the report without photos."
        ) from exc
    return PhotoUpload(id=fid, content_type=mime, size=len(content))


@router.delete("/student/complaints/photos/{file_id}", status_code=204)
async def discard_photo(file_id: str, member: dict = Depends(current_member)):
    if member["role"] != "student" or not await db.discard_report_photo(member["user_id"], file_id):
        raise not_found()
    return Response(status_code=204)


@router.get("/complaints/photos/{file_id}")
async def get_photo(file_id: str, member: dict = Depends(current_member)):
    f = await db.files.find_one({"id": file_id, "is_deleted": False})
    if not f or not is_report_photo(f):
        raise not_found()
    allowed = member["user_id"] == f["uploader_id"]
    if not allowed and f.get("complaint_id"):
        report = await db.complaints.find_one(
            {"id": f["complaint_id"], "photo_ids": file_id, "student_id": f["uploader_id"]}, {"owner_id": 1}
        )
        allowed = bool(
            report
            and (
                member["role"] == "admin"
                or (member["role"] == "owner" and report["owner_id"] == member["user_id"])
            )
        )
    if not allowed:
        raise not_found()
    try:
        data, _ = await read_owner_file(f)
    except FileNotFoundError:
        raise not_found()
    except Exception as exc:
        logger.exception("Cannot read maintenance photo %s", file_id)
        raise HTTPException(503, "Photo unavailable. Please retry.") from exc
    mime = detect_content_type(data)
    if mime not in IMAGE_TYPES:
        raise not_found()
    return Response(
        content=data,
        media_type=mime,
        headers={
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
            "Cross-Origin-Resource-Policy": "same-origin",
        },
    )
