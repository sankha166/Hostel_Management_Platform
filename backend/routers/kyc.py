"""Owner KYC / business verification, document uploads, admin review."""

import logging
import re
import uuid

from anyio import CapacityLimiter, to_thread
from fastapi import APIRouter, BackgroundTasks, Body, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response

from lib.authz import current_member, not_found, owner_member, require_role
from lib.db import db
from lib.kyc_validation import PHONE_RE, normalize_kyc, validate_kyc
from lib.notify import decision_email, notify, notify_admins
from lib.owner_files import (DOC_TYPES, IMAGE_TYPES, MAX_BYTES, UPLOAD_API_VERSION,
                             configured_storage_backend, detect_content_type, read_owner_file,
                             storage_status, store_owner_file)
from lib.property_media import card_preview, encode_photo
from lib.util import now_iso
from models.nexus import FileRef, Kyc, KycIn, KycRevisionSubmit, OwnerProfileEdit, ReviewIn

router = APIRouter()
logger = logging.getLogger(__name__)
# Decode one large photo per process to keep memory bounded on small API hosts.
_photo_limit = CapacityLimiter(1)

PURPOSES = {"kyc_doc": DOC_TYPES, "property_doc": DOC_TYPES, "property_image": IMAGE_TYPES, "avatar": IMAGE_TYPES}


def file_url(fid: str, purpose: str) -> str:
    return f"/api/public/images/{fid}" if purpose == "property_image" else f"/api/files/{fid}"


# ---- uploads -------------------------------------------------------------------

@router.get("/owner/files/status")
async def owner_files_status(response: Response, member: dict = Depends(owner_member)):
    response.headers["Cache-Control"] = "no-store"
    try:
        return await storage_status()
    except Exception as exc:
        logger.error("Owner storage status failed error=%s sqlstate=%s", type(exc).__name__, getattr(exc, "sqlstate", None))
        return {"upload_api": UPLOAD_API_VERSION,
                "storage_backend": "postgres" if configured_storage_backend() == "postgres" else "unavailable",
                "ready": False, "detail": "Storage check failed. Check the API terminal and its database connection."}


@router.post("/owner/files", response_model=FileRef)
async def upload_file(file: UploadFile = File(...), purpose: str = Form(...), member: dict = Depends(owner_member)):
    allowed = PURPOSES.get(purpose)
    if not allowed:
        raise HTTPException(status_code=422, detail="Unknown upload purpose")
    # Read at most one byte beyond the advertised limit, never the entire
    # arbitrary request. Keep the real detected content type, not the filename.
    try:
        data = await file.read(MAX_BYTES + 1)
    finally:
        await file.close()
    if not data:
        raise HTTPException(status_code=422, detail="The selected file is empty")
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="File must be under 8 MB")
    content_type = detect_content_type(data)
    ext = allowed.get(content_type or "")
    if not ext:
        raise HTTPException(status_code=415, detail="Select a valid JPG, PNG, WEBP" + (" or PDF" if "application/pdf" in allowed else ""))
    if file.content_type not in (None, "", "application/octet-stream", content_type):
        raise HTTPException(status_code=415, detail="The file type does not match its contents")
    preview = None
    if purpose == "property_image":
        data, preview = await to_thread.run_sync(encode_photo, data, limiter=_photo_limit)
        content_type = "image/webp"
    fid = str(uuid.uuid4())
    metadata = {"id": fid, "uploader_id": member["user_id"],
                "purpose": purpose, "complaint_id": None, "content_type": content_type,
                "size": len(data), "original_filename": (file.filename or "")[:255],
                "is_deleted": False, "created_at": now_iso()}
    if purpose == "property_image":
        metadata["photo_version"] = 1
    try:
        await store_owner_file(metadata, data, preview)
    except Exception as exc:
        # Log the exception category and a non-sensitive reference, not a
        # provider response that could include credentials or personal data.
        logger.error("Owner upload failed ref=%s error=%s sqlstate=%s", fid, type(exc).__name__, getattr(exc, "sqlstate", None))
        raise HTTPException(status_code=503, detail=f"File storage is unavailable. Try again or contact support (reference {fid[:8]}).") from exc
    return FileRef(id=fid, url=file_url(fid, purpose), content_type=content_type,
                   size=len(data), original_filename=metadata["original_filename"])


async def _stream(f: dict, cache: str) -> Response:
    try:
        data, ctype = await read_owner_file(f)
    except Exception as exc:
        logger.error("Owner file read failed ref=%s error=%s", f["id"], type(exc).__name__)
        raise HTTPException(status_code=503, detail="This file is temporarily unavailable") from exc
    # Do not serve HTML or active content as a private document.
    media_type = f.get("content_type") or ctype
    if media_type not in DOC_TYPES:
        raise HTTPException(status_code=415, detail="Unsupported document format")
    return Response(content=data, media_type=media_type,
                    headers={"Cache-Control": cache, "X-Content-Type-Options": "nosniff",
                             "Content-Disposition": "inline"})


@router.get("/files/{file_id}")
async def private_file(file_id: str, member: dict = Depends(current_member)):
    """KYC / property documents: only the uploader or an admin."""
    f = await db.files.find_one({"id": file_id, "is_deleted": False, "purpose": {"$in": ["kyc_doc", "property_doc", "avatar"]}}, {"_id": 0})
    if not f or (member["role"] != "admin" and f["uploader_id"] != member["user_id"]):
        raise not_found()
    # Admin KYC review is restricted to documents from the submitted application,
    # not newly uploaded files in an owner's unfinished draft.
    if member["role"] == "admin" and f["purpose"] == "kyc_doc" and f["uploader_id"] != member["user_id"]:
        kyc = await _get_kyc(f["uploader_id"])
        if not kyc or not kyc.get("submitted_at") or kyc.get("status") == "draft":
            raise not_found()
        snapshot = kyc.get("review_snapshot") or kyc
        if file_id not in snapshot.get("docs", {}).values():
            raise not_found()
    return await _stream(f, "private, no-store")


@router.get("/public/images/{file_id}")
async def public_image(file_id: str, size: str = "full"):
    if size not in ("full", "card"):
        raise not_found()
    result = await db.public_photo(file_id, small=size == "card")
    if not result or result[1] not in IMAGE_TYPES:
        raise not_found()
    data, mime, original_only = result
    if size == "card" and original_only and len(data) > 131072:
        # A card request for a legacy photo pays the encoding cost only on a miss.
        preview = await to_thread.run_sync(card_preview, data, limiter=_photo_limit)
        if preview:
            data, mime = preview, "image/webp"
            try:
                await db.save_listing_preview(file_id, preview)
            except Exception as exc:
                logger.warning("Could not retain listing preview (%s)", type(exc).__name__)
    return Response(content=data, media_type=mime, headers={
        "Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
        "X-RN-Public-Photo": "1",
        "Vercel-CDN-Cache-Control": "public, s-maxage=3600",
        "Vercel-Cache-Tag": f"listing-photo-{file_id}",
    })


async def assert_own_files(owner_id: str, ids: list[str], purposes: set[str]) -> None:
    ids = [i for i in ids if i]
    if not ids:
        return
    n = await db.files.count_documents({"id": {"$in": ids}, "uploader_id": owner_id, "purpose": {"$in": list(purposes)},
                                        "is_deleted": False})
    if n != len(set(ids)):
        raise HTTPException(status_code=422, detail="One of the attached files is invalid — re-upload it")


async def assert_photo(owner_id: str, photo: str) -> None:
    if photo and not await db.files.find_one({"id": photo, "uploader_id": owner_id,
                                               "content_type": {"$in": list(IMAGE_TYPES)},
                                               "purpose": "kyc_doc", "is_deleted": False}):
        raise HTTPException(status_code=422, detail="Profile photograph must be an uploaded image")


def _history(cur: dict | None) -> list[dict]:
    if not cur:
        return []
    if cur.get("history"):
        return list(cur["history"])
    # Backward-compatible timeline for applications created before history was stored.
    events = []
    if cur.get("submitted_at"):
        events.append({"action": "submitted", "at": cur["submitted_at"], "reason": ""})
    if cur.get("reviewed_at") and cur.get("status") in ("verified", "rejected"):
        events.append({"action": cur["status"], "at": cur["reviewed_at"],
                       "reason": cur.get("rejection_reason", "")})
    return events


async def _write_kyc(owner_id: str, cur: dict | None, doc: dict, user_changes: dict) -> None:
    if not await db.write_owner_kyc(owner_id, cur, doc, user_changes):
        raise HTTPException(status_code=409, detail="Verification changed in another request. Refresh and try again.")


async def _safe_notify(*args, admins: bool = False) -> None:
    try:
        await (notify_admins(*args) if admins else notify(*args))
    except Exception as exc:
        logger.warning("KYC notification delivery failed: %s", type(exc).__name__)


async def _safe_email(*args) -> None:
    try:
        await decision_email(*args)
    except Exception as exc:
        logger.warning("KYC email delivery failed: %s", type(exc).__name__)


# ---- owner KYC -------------------------------------------------------------------

async def _get_kyc(owner_id: str) -> dict | None:
    return await db.owner_kyc.find_one({"owner_id": owner_id}, {"_id": 0})


@router.get("/owner/kyc", response_model=Kyc)
async def my_kyc(member: dict = Depends(owner_member)):
    doc = await _get_kyc(member["user_id"])
    if doc:
        doc["personal"]["email"] = member["email"]
        if doc.get("revision_draft"):
            doc["revision_draft"]["personal"]["email"] = member["email"]
        return Kyc(**{**doc, "history": _history(doc)})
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
    await assert_photo(member["user_id"], d.photo)
    status = (cur or {}).get("status", "draft")
    kyc = Kyc(**body.model_dump(), owner_id=member["user_id"], status=status,
              host_code=(cur or {}).get("host_code", ""),
              rejection_reason=(cur or {}).get("rejection_reason", ""), updated_at=now_iso(),
              submitted_at=(cur or {}).get("submitted_at"), reviewed_at=(cur or {}).get("reviewed_at"),
              consented_at=(cur or {}).get("consented_at"), history=_history(cur))
    doc = kyc.model_dump()
    if cur and cur.get("submitted_at"):
        # Freeze the last submitted version for admin review while the owner
        # edits a rejected draft. Legacy submissions use their current fields.
        doc["review_snapshot"] = cur.get("review_snapshot") or KycIn.model_validate(cur).model_dump()
    await _write_kyc(member["user_id"], cur, doc, {"kyc_status": status})
    return kyc


async def _verified_record(member: dict) -> dict:
    cur = await _get_kyc(member["user_id"])
    if not cur or cur["status"] != "verified":
        raise HTTPException(status_code=409, detail="Only verified owners can start a new re-verification. Complete your current application first.")
    return cur


@router.patch("/owner/kyc/profile", response_model=Kyc)
async def edit_verified_profile(body: OwnerProfileEdit, member: dict = Depends(owner_member)):
    cur = await _verified_record(member)
    if cur.get("revision_draft"):
        raise HTTPException(status_code=409, detail="Continue or discard the saved re-verification draft before editing contact details.")
    phone, email, bio = body.alt_phone.strip(), body.business_email.strip(), body.description.strip()
    whatsapp = cur["personal"].get("whatsapp", "") if body.whatsapp is None else body.whatsapp.strip()
    if whatsapp and not PHONE_RE.fullmatch(whatsapp):
        raise HTTPException(422, "Enter a valid WhatsApp mobile number")
    if phone and not PHONE_RE.fullmatch(phone):
        raise HTTPException(status_code=422, detail="Enter a valid alternate mobile number")
    if email and not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(status_code=422, detail="Enter a valid support email")
    personal = {**cur["personal"], "alt_phone": phone, "whatsapp": whatsapp, "email": member["email"]}
    business = {**cur["business"], "business_email": email, "description": bio}
    now = now_iso()
    # The verified identity, government IDs, host type and documents never change here.
    snapshot = cur.get("review_snapshot") or KycIn.model_validate(cur).model_dump()
    snapshot = {**snapshot, "personal": {**snapshot["personal"], "alt_phone": phone, "whatsapp": whatsapp, "email": member["email"]},
                "business": {**snapshot["business"], "business_email": email, "description": bio}}
    doc = {**cur, "personal": personal, "business": business, "review_snapshot": snapshot,
           "updated_at": now, "history": [*_history(cur), {"action": "profile_updated", "at": now, "reason": ""}]}
    await _write_kyc(member["user_id"], cur, doc, {"public_whatsapp": whatsapp})
    return Kyc(**doc)


@router.put("/owner/kyc/reverification", response_model=Kyc)
async def save_reverification(body: KycIn, member: dict = Depends(owner_member)):
    cur = await _verified_record(member)
    body = normalize_kyc(body, member["email"])
    d = body.docs
    await assert_own_files(member["user_id"], [d.photo, d.id_proof, d.id_proof_front, d.id_proof_back,
                                               d.pan_card, d.business_doc, d.trade_license_doc], {"kyc_doc"})
    await assert_photo(member["user_id"], d.photo)
    now = now_iso()
    doc = {**cur, "revision_draft": body.model_dump(), "revision_updated_at": now, "updated_at": now}
    await _write_kyc(member["user_id"], cur, doc, {})
    return Kyc(**doc)


@router.delete("/owner/kyc/reverification", response_model=Kyc)
async def discard_reverification(member: dict = Depends(owner_member)):
    cur = await _verified_record(member)
    doc = {**cur, "revision_draft": None, "revision_updated_at": None, "updated_at": now_iso()}
    await _write_kyc(member["user_id"], cur, doc, {})
    return Kyc(**doc)


@router.post("/owner/kyc/submit", response_model=Kyc)
async def submit_kyc(consent: bool = Body(False, embed=True), member: dict = Depends(owner_member)):
    if not consent:
        raise HTTPException(status_code=422, detail="Confirm the verification consent before submitting")
    cur = await _get_kyc(member["user_id"])
    if not cur:
        raise HTTPException(status_code=422, detail="Save your profile details first")
    if cur["status"] in ("pending", "verified"):
        raise HTTPException(status_code=409, detail="Already " + cur["status"])
    return await _submit_application(cur, KycIn.model_validate(cur), member, reverify=bool(cur.get("host_code")))


@router.post("/owner/kyc/reverification/submit", response_model=Kyc)
async def submit_reverification(body: KycRevisionSubmit, member: dict = Depends(owner_member)):
    if not body.consent:
        raise HTTPException(status_code=422, detail="Confirm the verification consent before submitting")
    cur = await _verified_record(member)
    return await _submit_application(cur, body.details, member, reverify=True)


async def _submit_application(cur: dict, body: KycIn, member: dict, *, reverify: bool) -> Kyc:
    body = normalize_kyc(body, member["email"])
    errs = validate_kyc(body.model_dump())
    if errs:
        raise HTTPException(status_code=422, detail="Please complete: " + "; ".join(errs))
    docs = body.docs
    await assert_own_files(member["user_id"], [docs.photo, docs.id_proof_front, docs.id_proof_back, docs.pan_card, docs.business_doc, docs.trade_license_doc], {"kyc_doc"})
    await assert_photo(member["user_id"], docs.photo)
    now = now_iso()
    body.identity.pan_number = body.identity.pan_number.strip().upper()
    body.identity.id_number = body.identity.id_number.strip().upper()
    body.business.gstin = body.business.gstin.strip().upper()
    snapshot = body.model_dump()
    doc = {**cur, **snapshot, "status": "pending", "submitted_at": now, "consented_at": now,
           "reviewed_at": None, "rejection_reason": "", "updated_at": now,
           "history": [*_history(cur), {"action": "reverification_submitted" if reverify else "submitted", "at": now, "reason": ""}],
           "review_snapshot": snapshot, "revision_draft": None, "revision_updated_at": None}
    changes = {"kyc_status": "pending"}
    # A previously approved account name remains in use until new identity details are approved.
    if not reverify:
        changes["full_name"] = body.personal.full_name.strip() or member.get("full_name", "")
    await _write_kyc(member["user_id"], cur, doc, changes)
    await _safe_notify(member["user_id"], "Profile submitted for re-verification" if reverify else "Profile submitted for verification",
                       "Our team will review your details and documents.", "/owner/profile", "info")
    await _safe_notify("Owner re-verification" if reverify else "New owner verification", f"{body.personal.full_name} submitted KYC documents.",
                       "/admin?tab=verifications", admins=True)
    return Kyc(**doc)


# ---- admin review -------------------------------------------------------------------

@router.get("/admin/kyc", response_model=list[Kyc])
async def kyc_queue(status: str = "pending", admin: dict = Depends(require_role("admin"))):
    if status not in ("pending", "verified", "rejected", "all"):
        raise HTTPException(status_code=422, detail="Unknown verification status")
    q = {"status": {"$in": ["pending", "verified", "rejected"]}} if status == "all" else {"status": status}
    rows = await db.owner_kyc.find(q, {"_id": 0}).sort("submitted_at", -1).to_list(500)
    return [Kyc(**{**d, **(d.get("review_snapshot") or {}), "history": _history(d),
                   "revision_draft": None, "revision_updated_at": None}) for d in rows]


@router.get("/admin/kyc/{owner_id}", response_model=Kyc)
async def submitted_kyc(owner_id: str, admin: dict = Depends(require_role("admin"))):
    d = await _get_kyc(owner_id)
    if not d or d.get("status") not in ("pending", "verified", "rejected"):
        raise not_found()
    return Kyc(**{**d, **(d.get("review_snapshot") or {}), "history": _history(d),
                  "revision_draft": None, "revision_updated_at": None})


async def _decide_kyc(owner_id: str, approve: bool, reason: str, background: BackgroundTasks) -> Kyc:
    cur = await _get_kyc(owner_id)
    if not cur:
        raise not_found()
    if cur["status"] != "pending":
        raise HTTPException(status_code=409, detail=f"KYC is {cur['status']}, not pending")
    reason = reason.strip()
    if not approve and not 5 <= len(reason) <= 2000:
        raise HTTPException(status_code=422, detail="Give the owner a reason (5–2,000 characters)")
    now = now_iso()
    status = "verified" if approve else "rejected"
    doc = {**cur, "status": status, "reviewed_at": now, "updated_at": now,
           "rejection_reason": "" if approve else reason,
           "history": [*_history(cur), {"action": status, "at": now, "reason": "" if approve else reason}]}
    if approve:
        doc["host_code"] = cur.get("host_code") or f"RN-HOST-{uuid.uuid4().hex[:10].upper()}"
    changes = {"kyc_status": status}
    if approve:
        changes.update({"full_name": cur["personal"]["full_name"].strip(),
                        "phone": cur["personal"]["phone"],
                        "public_whatsapp": cur["personal"].get("whatsapp", ""),
                        "business_name": cur["business"]["brand_name"],
                        "business_address": ", ".join(filter(None, [cur["address"][key] for key in ("line1", "city", "district", "state", "pincode")]))})
    await _write_kyc(owner_id, cur, doc, changes)
    if approve:
        await _safe_notify(owner_id, "You're a Verified Host!", "Your profile is verified. You can now add properties.", "/owner/properties/new", "success")
        background.add_task(_safe_email, owner_id, f"kyc:{owner_id}:verified:{now}", "Your host profile is verified",
                             ["Great news — our team has verified your identity and business documents.",
                              "You can now list your hostels and PGs on Residential Nexus."], "Add a property", "/owner/properties/new")
    else:
        await _safe_notify(owner_id, "Verification needs changes", reason, "/owner/profile", "danger")
        background.add_task(_safe_email, owner_id, f"kyc:{owner_id}:rejected:{now}", "Your host verification needs changes",
                             ["We couldn't verify your profile yet.", f"Reason: {reason}",
                              "Please update the details or documents and submit again."], "Update my profile", "/owner/profile")
    return Kyc(**doc)


@router.post("/admin/kyc/{owner_id}/verify", response_model=Kyc)
async def verify_kyc(owner_id: str, background: BackgroundTasks, admin: dict = Depends(require_role("admin"))):
    return await _decide_kyc(owner_id, True, "", background)


@router.post("/admin/kyc/{owner_id}/reject", response_model=Kyc)
async def reject_kyc(owner_id: str, body: ReviewIn, background: BackgroundTasks, admin: dict = Depends(require_role("admin"))):
    return await _decide_kyc(owner_id, False, body.reason, background)
