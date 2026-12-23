"""Owner KYC / business verification, document uploads, admin review."""

import asyncio
import random
from lib.verification import enqueue, guard_manual, automatic
import re
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response

from lib.authz import current_member, not_found, owner_member, require_role
from lib.db import db, atomic
from lib.notify import decision_email, notify, notify_admins
from lib.storage import APP_NAME, get_object, put_object
from lib.util import now_iso
from models.nexus import FileRef, Kyc, KycIn, ReviewIn

router = APIRouter()

IMAGE_TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
DOC_TYPES = {**IMAGE_TYPES, "application/pdf": "pdf"}
PURPOSES = {"kyc_doc": DOC_TYPES, "property_doc": DOC_TYPES, "property_image": IMAGE_TYPES, "avatar": IMAGE_TYPES}
MAX_BYTES = 8 * 1024 * 1024

PAN_RE = re.compile(r"^[A-Z]{5}[0-9]{4}[A-Z]$")
GSTIN_RE = re.compile(r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")
PIN_RE = re.compile(r"^[1-9][0-9]{5}$")
PHONE_RE = re.compile(r"^(\+91[\s-]?)?[6-9][0-9]{4}[\s-]?[0-9]{5}$")
ID_RULES = {
    "aadhaar": (re.compile(r"^[2-9][0-9]{3}\s?[0-9]{4}\s?[0-9]{4}$"), "Aadhaar must be 12 digits"),
    "passport": (re.compile(r"^[A-Z][0-9]{7}$"), "Passport number looks like A1234567"),
    "driving_license": (re.compile(r"^[A-Z]{2}[0-9]{2}[\s-]?[0-9]{4,11}$"), "Driving licence looks like WB0120231234567"),
    "voter_id": (re.compile(r"^[A-Z]{3}[0-9]{7}$"), "Voter ID looks like ABC1234567"),
}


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
    data = await file.read(MAX_BYTES + 1)
    if not data or len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="File must be under 8 MB")
    if not {"jpg":data.startswith(bytes.fromhex("ffd8ff")), "png":data.startswith(bytes.fromhex("89504e470d0a1a0a")),
            "pdf":data.startswith(b"%PDF-"), "webp":data.startswith(b"RIFF") and data[8:12]==b"WEBP"}[ext]:
        raise HTTPException(415,"File contents do not match the selected type")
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
        return Kyc(**doc)
    return Kyc(owner_id=member["user_id"], personal={"full_name": member.get("full_name", ""),
               "email": member.get("email", ""), "phone": member.get("phone", "")})


@router.put("/owner/kyc", response_model=Kyc)
@atomic
async def save_kyc(body: KycIn, member: dict = Depends(owner_member)):
    cur = await _get_kyc(member["user_id"])
    if cur and cur["status"] in ("pending", "verified"):
        raise HTTPException(status_code=409, detail="Profile is " + ("under review" if cur["status"] == "pending" else "verified") + " — it can't be edited now")
    d = body.docs
    await assert_own_files(member["user_id"], [d.photo, d.id_proof, d.pan_card, d.business_doc], {"kyc_doc"})
    status = (cur or {}).get("status", "draft")
    kyc = Kyc(**body.model_dump(), owner_id=member["user_id"], status=status,
              rejection_reason=(cur or {}).get("rejection_reason", ""), updated_at=now_iso(),
              submitted_at=(cur or {}).get("submitted_at"), reviewed_at=(cur or {}).get("reviewed_at"))
    await db.owner_kyc.update_one({"owner_id": member["user_id"]}, {"$set": kyc.model_dump()}, upsert=True)
    if status in ("draft", "rejected"):
        await db.users.update_one({"user_id": member["user_id"]}, {"$set": {"kyc_status": status}})
    return kyc


def validate_kyc(k: dict) -> list[str]:
    p, a, b, i, d = k["personal"], k["address"], k["business"], k["identity"], k["docs"]
    errs = []
    if len(p["full_name"].strip()) < 3: errs.append("Full name")
    if not p["dob"]: errs.append("Date of birth")
    if not PHONE_RE.match(p["phone"].strip()): errs.append("Valid mobile number")
    if not a["line1"].strip() or not a["state"] or not a["city"].strip(): errs.append("Full address (line, state, city)")
    if not PIN_RE.match(a["pincode"].strip()): errs.append("6-digit PIN code")
    rule, msg = ID_RULES[i["id_type"]]
    if not rule.match(i["id_number"].strip().upper()): errs.append(msg)
    if not PAN_RE.match(i["pan_number"].strip().upper()): errs.append("PAN must look like ABCDE1234F")
    if b["gstin"] and not GSTIN_RE.match(b["gstin"].strip().upper()): errs.append("GSTIN must be 15 characters (e.g. 19AACCG4820K1Z2)")
    if not b["legal_name"].strip(): errs.append("Legal business / host name")
    if not d["photo"]: errs.append("Your photograph")
    if not d["id_proof"]: errs.append("Identity document upload")
    if not d["pan_card"]: errs.append("PAN card upload")
    return errs


@router.post("/owner/kyc/submit", response_model=Kyc)
@atomic
async def submit_kyc(consent: bool = False, member: dict = Depends(owner_member)):
    cur = await _get_kyc(member["user_id"])
    if not cur:
        raise HTTPException(status_code=422, detail="Save your profile details first")
    if cur["status"] in ("pending", "verified"):
        raise HTTPException(status_code=409, detail="Already " + cur["status"])
    if automatic() and not consent:
        raise HTTPException(422,"Authorize remote verification to continue")
    errs = validate_kyc(cur)
    if errs:
        raise HTTPException(status_code=422, detail="Please complete: " + "; ".join(errs))
    upd = {"status": "pending", "submitted_at": now_iso(), "rejection_reason": "",
           "identity.pan_number": cur["identity"]["pan_number"].strip().upper(),
           "business.gstin": cur["business"]["gstin"].strip().upper()}
    await db.owner_kyc.update_one({"owner_id": member["user_id"]}, {"$set": upd})
    await db.users.update_one({"user_id": member["user_id"]}, {"$set": {"kyc_status": "pending",
                              "full_name": cur["personal"]["full_name"].strip() or member.get("full_name", "")}})
    await enqueue("owner",member["user_id"],member["user_id"])
    await notify(member["user_id"], "Profile submitted for verification",
                 "Track your verification under Reservations.", "/owner/profile", "info")
    if not automatic():
        await notify_admins("New owner verification", f"{cur['personal']['full_name']} submitted KYC documents.", "/admin?tab=verifications")
    return Kyc(**{**cur, **{k: v for k, v in upd.items() if "." not in k}})


# ---- admin review -------------------------------------------------------------------

@router.get("/admin/kyc", response_model=list[Kyc])
async def kyc_queue(status: str = "pending", admin: dict = Depends(require_role("admin"))):
    q = {} if status == "all" else {"status": status}
    return [Kyc(**d) for d in await db.owner_kyc.find(q, {"_id": 0}).sort("submitted_at", -1).to_list(500)]


async def _decide_kyc(owner_id: str, approve: bool, reason: str) -> Kyc:
    guard_manual()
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
@atomic
async def verify_kyc(owner_id: str, admin: dict = Depends(require_role("admin"))):
    return await _decide_kyc(owner_id, True, "")


@router.post("/admin/kyc/{owner_id}/reject", response_model=Kyc)
@atomic
async def reject_kyc(owner_id: str, body: ReviewIn, admin: dict = Depends(require_role("admin"))):
    return await _decide_kyc(owner_id, False, body.reason)
