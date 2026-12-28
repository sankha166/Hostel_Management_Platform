"""Profile bootstrap & self-service: /me, /me/bootstrap, PATCH /me."""

import base64
import io
from datetime import date
from urllib.parse import quote
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Response, UploadFile
from PIL import Image, ImageOps
from starlette.concurrency import run_in_threadpool

from lib.authz import current_member, effective_role, not_found
from lib.db import db
from lib.kyc_validation import PIN_RE
from lib.payment_docs import MAX_UPLOAD
from lib.util import now_iso
from models.nexus import BootstrapIn, MeResponse, Profile, ProfileUpdate
from routers.admission import CHOICES

router = APIRouter()


def _profile(doc: dict) -> Profile:
    profile = Profile(**{k: doc.get(k, Profile.model_fields[k].default) for k in Profile.model_fields})
    if profile.role == "student" and not profile.avatar_url and doc.get("admission_photo_at"):
        profile.avatar_url = "/api/student/admission/photo?v=" + quote(doc["admission_photo_at"], safe="")
    return profile


@router.get("/me", response_model=MeResponse)
async def get_me(member: dict = Depends(current_member)):
    profile = _profile(member)
    # Keep the private portrait URL on the account response only, never on public listings.
    if profile.role == "owner" and not profile.avatar_url and profile.kyc_status != "none":
        record = await db.owner_kyc.find_one({"owner_id": profile.user_id}, {"docs": 1})
        photo = ((record or {}).get("docs") or {}).get("photo")
        if photo:
            profile.avatar_url = "/api/files/" + quote(photo, safe="")
    return MeResponse(bootstrapped=bool(member.get("bootstrapped_at")), profile=profile)


@router.post("/me/bootstrap", response_model=MeResponse)
async def bootstrap_me(body: BootstrapIn, member: dict = Depends(current_member)):
    """Complete profile details without allowing a role or sign-in email change."""
    role = member["role"]
    if body.role != role:
        raise HTTPException(status_code=403, detail="Account role cannot be changed here")
    if role == "owner" and member.get("kyc_status") in ("pending", "verified", "rejected"):
        if any(getattr(body, field) and getattr(body, field) != member.get(field)
               for field in ("full_name", "phone", "avatar_url")):
            raise HTTPException(status_code=409, detail="Use Profile & KYC to update submitted owner identity details")
    update = {
        "role": role,
        "bootstrapped_at": now_iso(),
    }
    if body.full_name:
        update["full_name"] = body.full_name
    elif not member.get("full_name"):
        update["full_name"] = "New User"
    if body.phone:
        update["phone"] = body.phone
    if body.avatar_url:
        if body.avatar_url != member.get("avatar_url") and not body.avatar_url.startswith("https://"):
            raise HTTPException(422, "Upload a profile photo in Settings")
        update["avatar_url"] = body.avatar_url
    await db.users.update_one({"user_id": member["user_id"]}, {"$set": update})
    doc = await db.users.find_one({"user_id": member["user_id"]}, {"_id": 0})
    return MeResponse(bootstrapped=True, profile=_profile({**doc, "role": effective_role(doc.get("role"))}))


@router.patch("/me", response_model=Profile)
async def update_me(body: ProfileUpdate, member: dict = Depends(current_member)):
    changes = {k: v for k, v in body.model_dump().items() if v is not None}
    if member["role"] == "student":
        changes = {k: v.strip() for k, v in changes.items()}
        for k, v in changes.items():
            if v and k in CHOICES and v not in CHOICES[k]:
                raise HTTPException(422, f"Select a valid {k.replace('_',' ')}")
            if k.endswith("pincode") and v and not PIN_RE.fullmatch(v):
                raise HTTPException(422, "Enter a six-digit PIN code")
    if changes.get("avatar_url") and changes["avatar_url"] != member.get("avatar_url"):
        if not changes["avatar_url"].startswith("https://"):
            raise HTTPException(422, "Upload a profile photo in Settings")
    if not changes:
        raise HTTPException(status_code=422, detail="nothing to update")
    if member["role"] == "owner" and member.get("kyc_status") in ("pending", "verified", "rejected"):
        identity = {"full_name", "phone", "avatar_url", "dob", "gender", "aadhaar", "address", "city", "business_name", "business_address"}
        if any(key in identity and value != member.get(key, "") for key, value in changes.items()):
            raise HTTPException(status_code=409, detail="Use Profile & KYC to update submitted owner identity details")
    if "aadhaar" in changes:
        a = str(changes["aadhaar"]).replace(" ", "")
        if a and (not a.isdigit() or len(a) != 12):
            raise HTTPException(status_code=422, detail="Aadhaar must be 12 digits")
        changes["aadhaar"] = "XXXX XXXX " + a[-4:] if a else ""
    if "dob" in changes and changes["dob"]:
        try:
            date.fromisoformat(changes["dob"])
        except ValueError:
            raise HTTPException(status_code=422, detail="dob must be YYYY-MM-DD")
    await db.users.update_one({"user_id": member["user_id"]}, {"$set": changes})
    doc = await db.users.find_one({"user_id": member["user_id"]}, {"_id": 0})
    return _profile({**doc, "role": effective_role(doc.get("role"))})


# Only explicitly shared display photos go here. Never resolve file IDs from
# admission, payment or KYC storage for a contact's avatar.
def thumbnail(raw: bytes) -> str:
    if len(raw) > MAX_UPLOAD:
        raise HTTPException(413, "Choose a photo up to 5 MB")
    try:
        with Image.open(io.BytesIO(raw), formats=("JPEG", "PNG", "WEBP")) as source:
            if source.width * source.height > 20_000_000 or getattr(source, "is_animated", False):
                raise ValueError()
            source.draft("RGB", (384, 384))
            image = ImageOps.fit(ImageOps.exif_transpose(source), (160, 160), Image.Resampling.LANCZOS)
            out = io.BytesIO()
            image.convert("RGB").save(out, "JPEG", quality=84, optimize=True)
            return base64.b64encode(out.getvalue()).decode("ascii")
    except (ValueError, OSError, Image.DecompressionBombError) as exc:
        raise HTTPException(422, "Choose a valid JPEG, PNG or WebP photograph") from exc


@router.post("/me/avatar", response_model=MeResponse)
async def upload_avatar(file: UploadFile, member: dict = Depends(current_member)):
    uid = member["user_id"]
    jpeg = await run_in_threadpool(thumbnail, await file.read(MAX_UPLOAD + 1))
    token = uuid4().hex
    url = "/api/avatars/" + token
    async with db.atomic("avatar:" + uid):
        await db.profile_pictures.update_one({"id": uid}, {"$set": {"token": token, "jpeg": jpeg}}, upsert=True)
        await db.users.update_one({"user_id": uid}, {"$set": {"avatar_url": url}})
    return await get_me({**member, "avatar_url": url})


@router.delete("/me/avatar", response_model=MeResponse)
async def remove_avatar(member: dict = Depends(current_member)):
    uid = member["user_id"]
    async with db.atomic("avatar:" + uid):
        await db.profile_pictures.delete_one({"id": uid})
        await db.users.update_one({"user_id": uid}, {"$set": {"avatar_url": ""}})
    return await get_me({**member, "avatar_url": ""})


@router.get("/avatars/{token}")
async def avatar(token: str, member: dict = Depends(current_member)):
    photo = await db.profile_pictures.find_one({"token": token})
    if not photo:
        raise not_found()
    return Response(base64.b64decode(photo["jpeg"]), media_type="image/jpeg", headers={
        "Cache-Control": "private, max-age=300", "Vary": "Cookie",
        "Cross-Origin-Resource-Policy": "same-origin", "X-Content-Type-Options": "nosniff",
    })
