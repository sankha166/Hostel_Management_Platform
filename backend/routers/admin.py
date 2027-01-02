"""Admin control center: platform stats, user & role management, moderation."""

from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from lib import admin_reports
from lib.authz import IN_ENV, ROLES, RANK, effective_role, require_role
from lib.db import db
from lib.notify import decision_email, notify
from lib.util import now_iso
from models.nexus import ReviewIn

router = APIRouter()


@router.get("/admin/stats")
async def admin_stats(member: dict = Depends(require_role("admin"))):
    return await admin_reports.stats()


@router.get("/admin/records/{section}")
async def admin_records(section: str, q: str = Query("", max_length=100),
                        status: str = Query("all", max_length=40),
                        page: int = Query(1, ge=1, le=1000000),
                        size: int = Query(12, ge=1, le=50), oldest: bool = False,
                        admin: dict = Depends(require_role("admin"))):
    result = await admin_reports.records(section, q, status, page, size, oldest)
    if section == "properties":
        result["items"] = await property_rows(result["items"])
    return result


class RoleIn(BaseModel):
    role: str


@router.get("/admin/users")
async def list_users(admin: dict = Depends(require_role("admin"))):
    fields = ("user_id", "full_name", "email", "phone", "joined_at", "env", "avatar_url")
    people = await db.users.find(IN_ENV, {key: 1 for key in (*fields, "role")}).to_list(2000)
    return {
        "roles": [r for r in ROLES if RANK[r] <= RANK[admin["role"]]],
        "users": sorted(
            [{**{k: p.get(k, "") for k in fields},
              "role": effective_role(p.get("role"))} for p in people],
            key=lambda x: x.get("joined_at") or "", reverse=True),
    }


@router.patch("/admin/users/{user_id}/role")
async def set_role(user_id: str, body: RoleIn, admin: dict = Depends(require_role("admin"))):
    if body.role not in ROLES or RANK[body.role] > RANK[admin["role"]]:
        raise HTTPException(status_code=403, detail="Not allowed")
    if user_id == admin["user_id"]:
        raise HTTPException(409, "You cannot change your own role")
    async with db.atomic("admin-role-change"):
        if not await db.users.find_one({"user_id": admin["user_id"], "role": "admin"}):
            raise HTTPException(403, "Admin access required")
        target = await db.users.find_one({"user_id": user_id}, {"role": 1})
        if not target:
            raise HTTPException(404, "Account not found")
        if target.get("role") != body.role:
            await db.users.update_one({"user_id": user_id}, {"$set": {"role": body.role}})
            async with db.connection() as conn:
                await conn.execute("DELETE FROM rn_sessions WHERE user_id = %s", (user_id,))
    return {"user_id": user_id, "role": body.role}


@router.get("/admin/properties")
async def all_properties(admin: dict = Depends(require_role("admin"))):
    props = await db.properties.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return await property_rows(props)


async def property_rows(props):
    grouped = defaultdict(list)
    if props:
        rows = await db.rooms.find({"property_id": {"$in": [p["id"] for p in props]}},
                                   {"property_id": 1, "beds_total": 1, "beds_occupied": 1}).to_list(None)
        for room in rows:
            grouped[room["property_id"]].append(room)
    out = []
    for p in props:
        rooms = grouped[p["id"]]
        total = sum(int(r.get("beds_total", 0)) for r in rooms)
        occ = sum(int(r.get("beds_occupied", 0)) for r in rooms)
        out.append({**{k: p.get(k, "") for k in ("id", "name", "type", "city", "state", "district", "pincode", "address",
                                                 "owner_name", "owner_id", "rating", "status", "created_at",
                                                 "submitted_at", "review_note", "maps_url", "contact_phone")},
                    "lat": p.get("lat"), "lng": p.get("lng"), "images": p.get("images", []),
                    "docs": p.get("docs", {}), "beds_total": total,
                    "rooms_count": len(rooms), "occupancy": round(occ / total * 100) if total else 0})
    return out


class PropertyStatusIn(BaseModel):
    status: str


@router.patch("/admin/properties/{property_id}/status")
async def set_property_status(property_id: str, body: PropertyStatusIn,
                              admin: dict = Depends(require_role("admin"))):
    if body.status not in ("active", "suspended"):
        raise HTTPException(status_code=422, detail="status must be active|suspended")
    res = await db.properties.update_one({"id": property_id, "status": {"$in": ["active", "suspended"]}},
                                         {"$set": {"status": body.status}})
    if not res.matched_count:
        raise HTTPException(status_code=404, detail="Not found")
    return {"id": property_id, "status": body.status}


@router.get("/admin/bookings")
async def all_bookings(admin: dict = Depends(require_role("admin"))):
    return await db.bookings.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)


@router.get("/admin/payments")
async def all_payments(admin: dict = Depends(require_role("admin"))):
    return await db.payments.find({}, {"_id": 0}).sort("due_date", -1).to_list(500)


@router.get("/admin/complaints")
async def all_complaints(admin: dict = Depends(require_role("admin"))):
    return await db.complaints.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)


async def _decide_property(property_id: str, approve: bool, reason: str) -> dict:
    p = await db.properties.find_one({"id": property_id}, {"_id": 0})
    if not p:
        raise HTTPException(status_code=404, detail="Not found")
    if p.get("status") != "pending_review":
        raise HTTPException(status_code=409, detail=f"Property is {p.get('status')}, not pending review")
    if not approve and len(reason.strip()) < 5:
        raise HTTPException(status_code=422, detail="Give the owner a reason (min 5 characters)")
    now = now_iso()
    status = "active" if approve else "rejected"
    result = await db.properties.update_one(
        {"id": property_id, "status": "pending_review"},
        {"$set": {"status": status, "reviewed_at": now, "review_note": "" if approve else reason.strip()}},
    )
    if not result.matched_count:
        raise HTTPException(409, "Another reviewer already decided this listing")
    link = f"/owner/properties/{property_id}"
    if approve:
        await notify(p["owner_id"], "Property approved & live", f"{p['name']} is now visible to students.", link, "success")
        await decision_email(p["owner_id"], f"prop:{property_id}:active:{now}", f"{p['name']} is now live",
                             [f"Your property {p['name']} has been verified and is now listed on Residential Nexus."], "View property", link)
    else:
        await notify(p["owner_id"], "Property needs changes", f"{p['name']}: {reason.strip()}", link, "danger")
        await decision_email(p["owner_id"], f"prop:{property_id}:rejected:{now}", f"{p['name']} needs changes",
                             [f"We couldn't approve {p['name']} yet.", f"Reason: {reason.strip()}",
                              "Edit the listing to fix this and it will be re-submitted automatically."], "Edit property", link)
    return {"id": property_id, "status": status}


@router.post("/admin/properties/{property_id}/approve")
async def approve_property(property_id: str, admin: dict = Depends(require_role("admin"))):
    return await _decide_property(property_id, True, "")


@router.post("/admin/properties/{property_id}/reject")
async def reject_property(property_id: str, body: ReviewIn, admin: dict = Depends(require_role("admin"))):
    return await _decide_property(property_id, False, body.reason)
