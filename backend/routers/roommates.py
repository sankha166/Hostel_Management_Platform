"""Roommate compatibility: a 5-question habits quiz, scored rule-based.

Answers are private. Students see first name + room + match % of others in their
hostel; the hostel owner sees the same scores for their tenants (no answers)."""

from fastapi import APIRouter, Depends, HTTPException

from lib.authz import current_member, not_found, owner_member
from lib.db import db
from lib.util import now_iso
from models.nexus import CompatPair, OwnerCompat, RoommateMatch, RoommateProfile, RoommateProfileIn

router = APIRouter()

# Ordered scales: adjacent answers are partly compatible. "Flexible"-type answers fit anyone.
SCALES: dict[str, list[str]] = {
    "sleep": ["early_bird", "flexible", "night_owl"],
    "study": ["silent", "music", "group"],
    "food": ["veg", "eggetarian", "non_veg"],
    "cleanliness": ["very_tidy", "tidy", "relaxed"],
    "noise": ["quiet", "moderate", "lively"],
}
WILDCARDS = {"flexible", "any"}
DIMS = list(SCALES)


def score(a: dict, b: dict) -> int:
    total = 0.0
    for d in DIMS:
        x, y = a.get(d), b.get(d)
        if x == y:
            total += 1
        elif x in WILDCARDS or y in WILDCARDS:
            total += 0.75
        elif x in SCALES[d] and y in SCALES[d] and abs(SCALES[d].index(x) - SCALES[d].index(y)) == 1:
            total += 0.5
    return round(total / len(DIMS) * 100)


def _first(name: str) -> str:
    return (name or "Student").split()[0]


async def _active_stay(student_id: str) -> dict | None:
    return await db.stays.find_one({"student_id": student_id, "status": {"$in": ["active", "notice_given"]}},
                                   {"_id": 0}, sort=[("created_at", -1)])


@router.get("/student/roommate-profile", response_model=RoommateProfile | None)
async def get_profile(member: dict = Depends(current_member)):
    doc = await db.roommate_profiles.find_one({"student_id": member["user_id"]}, {"_id": 0})
    return RoommateProfile(**doc) if doc else None


@router.put("/student/roommate-profile", response_model=RoommateProfile)
async def save_profile(body: RoommateProfileIn, member: dict = Depends(current_member)):
    if member["role"] != "student":
        raise HTTPException(status_code=403, detail="Students only")
    prof = RoommateProfile(student_id=member["user_id"], updated_at=now_iso(), **body.model_dump())
    await db.roommate_profiles.update_one({"student_id": member["user_id"]}, {"$set": prof.model_dump()}, upsert=True)
    return prof


@router.get("/student/roommates", response_model=list[RoommateMatch])
async def my_matches(member: dict = Depends(current_member)):
    mine = await db.roommate_profiles.find_one({"student_id": member["user_id"]}, {"_id": 0})
    if not mine:
        raise HTTPException(status_code=409, detail="Fill in the habits quiz first")
    stay = await _active_stay(member["user_id"])
    if not stay:
        return []
    others = await db.stays.find({"property_id": stay["property_id"], "status": {"$in": ["active", "notice_given"]},
                                  "student_id": {"$ne": member["user_id"]}}, {"_id": 0}).to_list(500)
    profs = {p["student_id"]: p for p in await db.roommate_profiles.find(
        {"student_id": {"$in": [s["student_id"] for s in others]}}, {"_id": 0}).to_list(500)}
    photos = {person["user_id"]: person.get("avatar_url", "") for person in await db.users.find(
        {"user_id": {"$in": list(profs)}}, {"user_id": 1, "avatar_url": 1}).to_list(500)} if profs else {}
    out = [RoommateMatch(avatar_url=photos.get(s["student_id"], ""),
                         first_name=_first(s.get("student_name", "")), room_number=s.get("room_number", ""),
                         same_room=s.get("room_id") == stay.get("room_id"), match=score(mine, profs[s["student_id"]]))
           for s in others if s["student_id"] in profs]
    return sorted(out, key=lambda m: -m.match)


@router.get("/owner/properties/{property_id}/compatibility", response_model=OwnerCompat)
async def owner_compat(property_id: str, member: dict = Depends(owner_member)):
    prop = await db.properties.find_one({"id": property_id}, {"_id": 0, "owner_id": 1})
    if not prop or (member["role"] != "admin" and prop["owner_id"] != member["user_id"]):
        raise not_found()
    stays = await db.stays.find({"property_id": property_id, "status": {"$in": ["active", "notice_given"]}},
                                {"_id": 0}).to_list(1000)
    profs = {p["student_id"]: p for p in await db.roommate_profiles.find(
        {"student_id": {"$in": [s["student_id"] for s in stays]}}, {"_id": 0}).to_list(1000)}
    with_p = [s for s in stays if s["student_id"] in profs]
    pairs = [CompatPair(a_name=a.get("student_name", ""), a_room=a.get("room_number", ""),
                        b_name=b.get("student_name", ""), b_room=b.get("room_number", ""),
                        same_room=a.get("room_id") == b.get("room_id"),
                        match=score(profs[a["student_id"]], profs[b["student_id"]]))
             for i, a in enumerate(with_p) for b in with_p[i + 1:]]
    pairs.sort(key=lambda p: (not p.same_room, -p.match))
    return OwnerCompat(tenants_total=len(stays), tenants_with_quiz=len(with_p), pairs=pairs[:100])
