"""Profile bootstrap & self-service: /me, /me/bootstrap, PATCH /me."""

from fastapi import APIRouter, Depends, HTTPException
from datetime import date

from lib.authz import current_member, effective_role
from lib.db import db
from lib.seedclaim import claim_seed_data
from lib.util import now_iso
from models.nexus import BootstrapIn, MeResponse, Profile, ProfileUpdate

router = APIRouter()


def _profile(doc: dict) -> Profile:
    return Profile(**{k: doc.get(k, Profile.model_fields[k].default) for k in Profile.model_fields})


@router.get("/me", response_model=MeResponse)
async def get_me(member: dict = Depends(current_member)):
    return MeResponse(
        bootstrapped=bool(member.get("bootstrapped_at")),
        profile=_profile(member),
    )


@router.post("/me/bootstrap", response_model=MeResponse)
async def bootstrap_me(body: BootstrapIn, member: dict = Depends(current_member)):
    """First sign-in: store profile details, self-select student/owner, adopt seed data."""
    role = member["role"]
    if body.role == "owner" and role == "student":  # self-select up from the default only; never touch admin
        role = "owner"
    update = {
        "role": role,
        "bootstrapped_at": now_iso(),
    }
    if body.full_name:
        update["full_name"] = body.full_name
    elif not member.get("full_name"):
        update["full_name"] = "New User"
    if body.email:
        update["email"] = body.email
    if body.phone:
        update["phone"] = body.phone
    if body.avatar_url:
        update["avatar_url"] = body.avatar_url
    await db.users.update_one({"user_id": member["user_id"]}, {"$set": update})
    display_name = update.get("full_name") or member.get("full_name") or "New User"
    claimed = await claim_seed_data(role, member["user_id"], display_name)
    doc = await db.users.find_one({"user_id": member["user_id"]}, {"_id": 0})
    return MeResponse(bootstrapped=True, profile=_profile({**doc, "role": effective_role(doc.get("role"))}))


@router.patch("/me", response_model=Profile)
async def update_me(body: ProfileUpdate, member: dict = Depends(current_member)):
    changes = {k: v for k, v in body.model_dump().items() if v is not None}
    if not changes:
        raise HTTPException(status_code=422, detail="nothing to update")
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
