"""Student-only document vault and explicitly submitted booking snapshots."""

from datetime import date
import re
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Response, UploadFile, Form, File
from starlette.concurrency import run_in_threadpool

from lib.authz import not_found, require_role, owner_member
from lib.db import db
from lib.payment_docs import MAX_UPLOAD, normalize_document, save_attachment
from lib.util import today, now_iso

router = APIRouter()
student_only = require_role("student")
Document = Literal["photo", "government", "institute", "signature", "guardian", "address"]
ID_TYPES = ["Aadhaar (masked)", "Voter ID", "Passport", "Driving licence"]
DOCUMENTS = {
    "photo": ["Passport-size photo", "Recent portrait"],
    "government": ID_TYPES,
    "institute": ["College ID", "University ID", "Institute ID", "School ID"],
    "signature": ["Scanned signature", "Photographed signature"],
    "guardian": ID_TYPES,
    "address": ["Utility bill", "Rental agreement", *ID_TYPES],
}
REQUIRED = [k for k in DOCUMENTS if k != "address"]
SECTIONS = {
    "Personal": ["full_name", "phone", "dob", "gender", "blood_group"],
    "Education": [
        "college",
        "institute_type",
        "course",
        "study_year",
        "college_address",
        "college_state",
        "college_district",
        "college_city",
        "college_pincode",
    ],
    "Address": ["address", "state", "district", "city", "pincode"],
    "Guardian": ["guardian_name", "guardian_phone", "guardian_relation"],
}
ALTERNATE = ["alternate_name", "alternate_phone", "alternate_relation"]
CHOICES = {
    "blood_group": ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-", "Unknown"],
    "gender": ["Female", "Male", "Non-binary", "Other", "Prefer not to say"],
    "institute_type": ["College", "University", "School", "Polytechnic", "Training institute", "Other"],
    "study_year": [f"Year {i}" for i in range(1, 7)] + ["Research", "Other"],
    "guardian_relation": [
        "Mother",
        "Father",
        "Legal guardian",
        "Sibling",
        "Grandparent",
        "Aunt",
        "Uncle",
        "Other",
    ],
}
CHOICES["alternate_relation"] = CHOICES["guardian_relation"]


def required_fields(user):
    names = [key for section in SECTIONS.values() for key in section]
    if any((user.get(k) or "").strip() for k in ALTERNATE):
        names.extend(ALTERNATE)
    return names


def summary(user, files):
    fields = required_fields(user)
    missing = []
    for k in fields:
        val = (user.get(k) or "").strip()
        valid = bool(val)
        if k in CHOICES:
            valid = val in CHOICES[k]
        if k.endswith("phone"):
            valid = bool(re.fullmatch(r"\+?[0-9]{7,15}", re.sub(r"[ ()-]", "", val)))
        if k.endswith("pincode"):
            valid = bool(re.fullmatch(r"[1-9][0-9]{5}", val))
        if k == "dob":
            try:
                valid = date.fromisoformat(val) < today()
            except ValueError:
                valid = False
        if not valid:
            missing.append(k)
    remaining = [k for k in REQUIRED if not files.get(k)]
    total = len(fields) + len(REQUIRED)
    return dict(
        missing=missing,
        documents=list(files),
        required=REQUIRED,
        ready=not missing and not remaining,
        total=total,
        completed=total - len(missing) - len(remaining),
    )


async def record(uid):
    return await db.student_documents.find_one({"id": uid}) or {}


async def vault(uid):
    return (await record(uid)).get("files", {})


@router.get("/student/admission")
async def progress(member: dict = Depends(student_only)):
    uid = member["user_id"]
    current = await record(uid)
    return {
        **summary(await db.users.find_one({"user_id": uid}), current.get("files", {})),
        "types": current.get("types", {}),
        "options": DOCUMENTS,
        "choices": CHOICES,
    }


@router.post("/student/documents")
async def upload_document(
    kind: Document = Form(...),
    document_type: str = Form(...),
    file: UploadFile = File(...),
    member: dict = Depends(student_only),
):
    if document_type not in DOCUMENTS[kind]:
        raise HTTPException(422, "Choose a valid document type for this section")
    return await store_document(kind, file, member, document_type)


@router.post("/student/admission/{kind}")
async def upload(kind: Document, file: UploadFile, member: dict = Depends(student_only)):
    # Legacy clients don't identify the proof type. Never infer an ID type from the file.
    return await store_document(kind, file, member, "")


async def store_document(kind, file, member, document_type):
    uid = member["user_id"]
    doc = await run_in_threadpool(normalize_document, await file.read(MAX_UPLOAD + 1), as_pdf=False)
    if kind in ("photo", "signature") and doc[1] != "image/jpeg":
        raise HTTPException(422, "Choose a photo or signature in JPEG, PNG or WebP format")
    async with db.atomic("documents:" + uid):
        saved = await record(uid)
        files = saved.get("files", {})
        types = saved.get("types", {})
        types[kind] = document_type
        files[kind] = await save_attachment(db, doc)
        if kind == "photo":
            await db.users.update_one({"user_id": uid}, {"$set": {"admission_photo_at": now_iso()}})
        await db.student_documents.update_one(
            {"id": uid}, {"$set": {"files": files, "types": types}}, upsert=True
        )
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


@router.get("/student/documents/{kind}")
@router.get("/student/admission/{kind}")
async def preview(kind: Document, member: dict = Depends(student_only)):
    return await show_file((await vault(member["user_id"])).get(kind))


async def submit_profile(b):
    uid = b["student_id"]
    user = await db.users.find_one({"user_id": uid, "role": "student"})
    current = await record(uid)
    files = current.get("files", {})
    if not user or not summary(user, files)["ready"]:
        raise HTTPException(
            422, "Complete your student profile and all five documents before continuing."
        )
    profile = {k: user[k] for k in required_fields(user)}
    profile["email"] = user.get("email", "")
    await db.booking_submissions.update_one(
        {"id": b["id"]},
        {
            "$set": {
                "profile": profile,
                "files": files,
                "types": current.get("types", {}),
                "submitted_at": now_iso(),
            }
        },
        upsert=True,
    )


async def submission(bid, member):
    b = await db.bookings.find_one(
        {"id": bid, "owner_id": member["user_id"], "status": {"$in": ["accepted", "holding", "approved"]}}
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
        "types": result.get("types", {}),
        "submitted_at": result["submitted_at"],
    }


@router.get("/owner/bookings/{bid}/submission/{kind}")
async def submitted_file(bid: str, kind: Document, member: dict = Depends(owner_member)):
    return await show_file((await submission(bid, member))["files"].get(kind))
