"""Profile bootstrap & self-service: /me, /me/bootstrap, PATCH /me."""

from fastapi import APIRouter, Depends, HTTPException
from datetime import date
from urllib.parse import quote

from lib.authz import current_member, effective_role
from lib.db import db
from lib.util import now_iso
from routers.admission import CHOICES
from lib.kyc_validation import PIN_RE
from models.nexus import BootstrapIn, MeResponse, Profile, ProfileUpdate

router = APIRouter()


def _profile(doc: dict) -> Profile:
    profile = Profile(**{k: doc.get(k, Profile.model_fields[k].default) for k in Profile.model_fields})
    if profile.role == "student" and doc.get("admission_photo_at"):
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
