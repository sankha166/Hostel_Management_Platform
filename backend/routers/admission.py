"""Student-only document vault and explicitly submitted booking snapshots."""

from datetime import date
import re
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Response, UploadFile
from starlette.concurrency import run_in_threadpool

from lib.authz import not_found, require_role, owner_member
from lib.db import db
from lib.payment_docs import MAX_UPLOAD, normalize_document, save_attachment
from lib.util import today, now_iso

router = APIRouter()
student_only = require_role("student")
Document = Literal["photo", "government", "institute", "signature", "guardian"]
DOCUMENTS = {
    "photo": "Photograph",
    "government": "Government ID",
    "institute": "Institute ID",
    "signature": "Signature",
    "guardian": "Guardian ID",
}
SECTIONS = {
    "Personal": ["full_name", "phone", "dob", "gender"],
    "Education": ["college", "course"],
    "Address": ["address", "city"],
    "Guardian": ["guardian_name", "guardian_phone"],
}


def summary(user, files):
    missing = []
    for fields in SECTIONS.values():
        for k in fields:
            val = (user.get(k) or "").strip()
            valid = bool(val)
            if k.endswith("phone"):
                valid = bool(re.fullmatch(r"\+?[0-9]{7,15}", re.sub(r"[ ()-]", "", val)))
            if k == "dob":
                try:
                    valid = date.fromisoformat(val) < today()
                except ValueError:
                    valid = False
            if not valid:
                missing.append(k)
    return dict(
        missing=missing, documents=list(files), ready=not missing and all(k in files for k in DOCUMENTS)
    )


async def vault(uid):
    return (await db.student_documents.find_one({"id": uid}) or {}).get("files", {})


@router.get("/student/admission")
async def progress(member: dict = Depends(student_only)):
    uid = member["user_id"]
    return summary(await db.users.find_one({"user_id": uid}), await vault(uid))


@router.post("/student/admission/{kind}")
async def upload(kind: Document, file: UploadFile, member: dict = Depends(student_only)):
    uid = member["user_id"]
    doc = await run_in_threadpool(normalize_document, await file.read(MAX_UPLOAD + 1), as_pdf=False)
    if kind in ("photo", "signature") and doc[1] != "image/jpeg":
        raise HTTPException(422, "Choose a photo or signature in JPEG, PNG or WebP format")
    async with db.atomic("documents:" + uid):
        files = await vault(uid)
        files[kind] = await save_attachment(db, doc)
        if kind == "photo":
            await db.users.update_one({"user_id": uid}, {"$set": {"admission_photo_at": now_iso()}})
        await db.student_documents.update_one({"id": uid}, {"$set": {"files": files}}, upsert=True)
    return {"ok": True}


async def show_file(fid):
    result = await db.read_owner_file(fid) if fid else None
    if not result:
        raise not_found()
    raw, mime = result
    headers = {
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox",
        "Cross-Origin-Resource-Policy": "same-origin",
    }
    if mime == "application/pdf":
        headers["Content-Disposition"] = 'attachment; filename="document.pdf"'
    return Response(raw, media_type=mime, headers=headers)


@router.get("/student/admission/{kind}")
async def preview(kind: Document, member: dict = Depends(student_only)):
    return await show_file((await vault(member["user_id"])).get(kind))


async def submit_profile(b):
    uid = b["student_id"]
    user = await db.users.find_one({"user_id": uid, "role": "student"})
    files = await vault(uid)
    if not user or not summary(user, files)["ready"]:
        raise HTTPException(
            422, "Complete your student profile and all five documents before reserving a bed."
        )
    profile = {k: user[k] for section in SECTIONS.values() for k in section}
    profile["email"] = user.get("email", "")
    await db.booking_submissions.update_one(
        {"id": b["id"]},
        {"$set": {"profile": profile, "files": files, "submitted_at": now_iso()}},
        upsert=True,
    )


async def submission(bid, member):
    b = await db.bookings.find_one(
        {"id": bid, "owner_id": member["user_id"], "status": {"$in": ["holding", "approved"]}}
    )
    if not b:
        raise not_found()
    if b["status"] == "approved" and not await db.stays.find_one(
        {"id": b.get("stay_id"), "status": {"$ne": "checked_out"}}
    ):
        raise not_found()
    result = await db.booking_submissions.find_one({"id": bid})
    if not result:
        raise not_found()
    return result


@router.get("/owner/bookings/{bid}/submission")
async def submitted_data(bid: str, member: dict = Depends(owner_member)):
    result = await submission(bid, member)
    return {
        "profile": result["profile"],
        "documents": list(result["files"]),
        "submitted_at": result["submitted_at"],
    }


@router.get("/owner/bookings/{bid}/submission/{kind}")
async def submitted_file(bid: str, kind: Document, member: dict = Depends(owner_member)):
    return await show_file((await submission(bid, member))["files"].get(kind))
