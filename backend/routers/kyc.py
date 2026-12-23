"""Owner KYC / business verification, document uploads, admin review."""

import asyncio
import random
import uuid

from fastapi import APIRouter, Body, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response

from lib.authz import current_member, not_found, owner_member, require_role
from lib.db import db
from lib.kyc_validation import normalize_kyc, validate_kyc
from lib.notify import decision_email, notify, notify_admins
from lib.storage import APP_NAME, get_object, put_object
from lib.util import now_iso
from models.nexus import FileRef, Kyc, KycIn, ReviewIn

router = APIRouter()

IMAGE_TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
DOC_TYPES = {**IMAGE_TYPES, "application/pdf": "pdf"}
PURPOSES = {"kyc_doc": DOC_TYPES, "property_doc": DOC_TYPES, "property_image": IMAGE_TYPES, "avatar": IMAGE_TYPES}
MAX_BYTES = 8 * 1024 * 1024


def file_url(fid: str, purpose: str) -> str:
    return f"/api/public/images/{fid}" if purpose == "property_image" else f"/api/files/{fid}"


# ---- uploads -------------------------------------------------------------------

@router.post("/owner/files", response_model=FileRef)
async def upload_file(file: UploadFile = File(...), purpose: str = Form(...), member: dict = Depends(owner_member)):
    allowed = PURPOSES.get(purpose)
    if not allowed:
        raise HTTPException(status_code=422, detail="Unknown upload purpose")
    ext = allowed.get(file.content_type or "")
    if not ext:
        raise HTTPException(status_code=415, detail="Use JPG, PNG, WEBP" + (" or PDF" if "application/pdf" in allowed else ""))
    data = await file.read()
    if not data or len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="File must be under 8 MB")
    fid = str(uuid.uuid4())
    path = f"{APP_NAME}/{purpose}/{member['user_id']}/{fid}.{ext}"
    try:
        res = await asyncio.to_thread(put_object, path, data, file.content_type)
    except Exception:
        raise HTTPException(status_code=502, detail="Upload failed — please try again")
    await db.files.insert_one({"id": fid, "storage_path": res.get("path", path), "uploader_id": member["user_id"],
                               "purpose": purpose, "complaint_id": None, "content_type": file.content_type,
                               "size": len(data), "original_filename": file.filename or "", "is_deleted": False,
                               "created_at": now_iso()})
    return FileRef(id=fid, url=file_url(fid, purpose), content_type=file.content_type, size=len(data),
                   original_filename=file.filename or "")


async def _stream(f: dict, cache: str) -> Response:
    try:
        data, ctype = await asyncio.to_thread(get_object, f["storage_path"])
    except Exception:
        raise HTTPException(status_code=502, detail="File unavailable")
    return Response(content=data, media_type=f.get("content_type") or ctype, headers={"Cache-Control": cache})


@router.get("/files/{file_id}")
async def private_file(file_id: str, member: dict = Depends(current_member)):
    """KYC / property documents: only the uploader or an admin."""
    f = await db.files.find_one({"id": file_id, "is_deleted": False, "purpose": {"$in": ["kyc_doc", "property_doc", "avatar"]}}, {"_id": 0})
    if not f or (member["role"] != "admin" and f["uploader_id"] != member["user_id"]):
        raise not_found()
    return await _stream(f, "private, max-age=600")


@router.get("/public/images/{file_id}")
async def public_image(file_id: str):
    """Property photos are listing content — public by design (never documents)."""
    f = await db.files.find_one({"id": file_id, "is_deleted": False, "purpose": "property_image"}, {"_id": 0})
    if not f:
        raise not_found()
    return await _stream(f, "public, max-age=86400")


async def assert_own_files(owner_id: str, ids: list[str], purposes: set[str]) -> None:
    ids = [i for i in ids if i]
    if not ids:
        return
    n = await db.files.count_documents({"id": {"$in": ids}, "uploader_id": owner_id, "purpose": {"$in": list(purposes)},
                                        "is_deleted": False})
    if n != len(set(ids)):
        raise HTTPException(status_code=422, detail="One of the attached files is invalid — re-upload it")


# ---- owner KYC -------------------------------------------------------------------

async def _get_kyc(owner_id: str) -> dict | None:
    return await db.owner_kyc.find_one({"owner_id": owner_id}, {"_id": 0})


@router.get("/owner/kyc", response_model=Kyc)
async def my_kyc(member: dict = Depends(owner_member)):
    doc = await _get_kyc(member["user_id"])
    if doc:
        doc["personal"]["email"] = member["email"]
        return Kyc(**doc)
    return Kyc(owner_id=member["user_id"], personal={"full_name": member.get("full_name", ""),
               "email": member.get("email", ""), "phone": member.get("phone", "")})


@router.put("/owner/kyc", response_model=Kyc)
async def save_kyc(body: KycIn, member: dict = Depends(owner_member)):
    cur = await _get_kyc(member["user_id"])
    if cur and cur["status"] in ("pending", "verified"):
        raise HTTPException(status_code=409, detail="Profile is " + ("under review" if cur["status"] == "pending" else "verified") + " — it can't be edited now")
    body = normalize_kyc(body, member["email"])
    d = body.docs
    await assert_own_files(member["user_id"], [d.photo, d.id_proof, d.id_proof_front, d.id_proof_back, d.pan_card, d.business_doc, d.trade_license_doc], {"kyc_doc"})
    status = (cur or {}).get("status", "draft")
    kyc = Kyc(**body.model_dump(), owner_id=member["user_id"], status=status,
              rejection_reason=(cur or {}).get("rejection_reason", ""), updated_at=now_iso(),
              submitted_at=(cur or {}).get("submitted_at"), reviewed_at=(cur or {}).get("reviewed_at"))
    await db.owner_kyc.update_one({"owner_id": member["user_id"]}, {"$set": kyc.model_dump()}, upsert=True)
    if status in ("draft", "rejected"):
        await db.users.update_one({"user_id": member["user_id"]}, {"$set": {"kyc_status": status}})
    return kyc


@router.post("/owner/kyc/submit", response_model=Kyc)
async def submit_kyc(consent: bool = Body(False, embed=True), member: dict = Depends(owner_member)):
    if not consent:
        raise HTTPException(status_code=422, detail="Confirm the verification consent before submitting")
    cur = await _get_kyc(member["user_id"])
    if not cur:
        raise HTTPException(status_code=422, detail="Save your profile details first")
    if cur["status"] in ("pending", "verified"):
        raise HTTPException(status_code=409, detail="Already " + cur["status"])
    body = normalize_kyc(KycIn.model_validate(cur), member["email"])
    errs = validate_kyc(body.model_dump())
    if errs:
        raise HTTPException(status_code=422, detail="Please complete: " + "; ".join(errs))
    docs = body.docs
    await assert_own_files(member["user_id"], [docs.photo, docs.id_proof_front, docs.id_proof_back, docs.pan_card, docs.business_doc, docs.trade_license_doc], {"kyc_doc"})
    now = now_iso()
    body.identity.pan_number = body.identity.pan_number.strip().upper()
    body.identity.id_number = body.identity.id_number.strip().upper()
    body.business.gstin = body.business.gstin.strip().upper()
    upd = {**body.model_dump(), "status": "pending", "submitted_at": now, "consented_at": now,
           "reviewed_at": None, "rejection_reason": "", "updated_at": now}
    await db.owner_kyc.update_one({"owner_id": member["user_id"]}, {"$set": upd})
    await db.users.update_one({"user_id": member["user_id"]}, {"$set": {"kyc_status": "pending",
                              "full_name": cur["personal"]["full_name"].strip() or member.get("full_name", "")}})
    await notify(member["user_id"], "Profile submitted for verification",
                 "Our team is reviewing your documents. This usually takes under 24 hours.", "/owner/profile", "info")
    await notify_admins("New owner verification", f"{cur['personal']['full_name']} submitted KYC documents.", "/admin?tab=verifications")
    return Kyc(**{**cur, **upd})


# ---- admin review -------------------------------------------------------------------

@router.get("/admin/kyc", response_model=list[Kyc])
async def kyc_queue(status: str = "pending", admin: dict = Depends(require_role("admin"))):
    q = {} if status == "all" else {"status": status}
    return [Kyc(**d) for d in await db.owner_kyc.find(q, {"_id": 0}).sort("submitted_at", -1).to_list(500)]


async def _decide_kyc(owner_id: str, approve: bool, reason: str) -> Kyc:
    cur = await _get_kyc(owner_id)
    if not cur:
        raise not_found()
    if cur["status"] != "pending":
        raise HTTPException(status_code=409, detail=f"KYC is {cur['status']}, not pending")
    if not approve and len(reason.strip()) < 5:
        raise HTTPException(status_code=422, detail="Give the owner a reason (min 5 characters)")
    now = now_iso()
    upd = {"status": "verified" if approve else "rejected", "reviewed_at": now,
           "rejection_reason": "" if approve else reason.strip()}
    if approve:
        upd["host_code"] = f"RN-HOST-{random.randint(10000, 99999)}"
    await db.owner_kyc.update_one({"owner_id": owner_id}, {"$set": upd})
    await db.users.update_one({"user_id": owner_id}, {"$set": {"kyc_status": upd["status"]}})
    if approve:
        await notify(owner_id, "You're a Verified Host!", "Your profile is verified. You can now add properties.", "/owner/properties/new", "success")
        await decision_email(owner_id, f"kyc:{owner_id}:verified:{now}", "Your host profile is verified",
                             ["Great news — our team has verified your identity and business documents.",
                              "You can now list your hostels and PGs on Residential Nexus."], "Add a property", "/owner/properties/new")
    else:
        await notify(owner_id, "Verification needs changes", reason.strip(), "/owner/profile", "danger")
        await decision_email(owner_id, f"kyc:{owner_id}:rejected:{now}", "Your host verification needs changes",
                             ["We couldn't verify your profile yet.", f"Reason: {reason.strip()}",
                              "Please update the details or documents and submit again."], "Update my profile", "/owner/profile")
    return Kyc(**{**cur, **upd})


@router.post("/admin/kyc/{owner_id}/verify", response_model=Kyc)
async def verify_kyc(owner_id: str, admin: dict = Depends(require_role("admin"))):
    return await _decide_kyc(owner_id, True, "")


@router.post("/admin/kyc/{owner_id}/reject", response_model=Kyc)
async def reject_kyc(owner_id: str, body: ReviewIn, admin: dict = Depends(require_role("admin"))):
    return await _decide_kyc(owner_id, False, body.reason)
