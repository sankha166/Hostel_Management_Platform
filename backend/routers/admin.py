"""Admin control center: platform stats, user & role management, moderation."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from lib.authz import (IN_ENV, ROLES, RANK, current_member, effective_role,
                       require_role)
from lib.verification import guard_manual, eligible
from lib.db import db, atomic
from lib.notify import decision_email, notify
from lib.util import now_iso
from models.nexus import ReviewIn
from lib.util import last_n_month_labels, month_label
from datetime import date

router = APIRouter()


@router.get("/admin/stats")
async def admin_stats(member: dict = Depends(require_role("admin"))):
    users = await db.users.find(IN_ENV, {"_id": 0}).to_list(2000)
    by_role = {"admin": 0, "owner": 0, "student": 0}
    for u in users:
        by_role[effective_role(u.get("role"))] = by_role.get(effective_role(u.get("role")), 0) + 1
    props = await db.properties.find({}, {"_id": 0}).to_list(1000)
    rooms = await db.rooms.find({}, {"_id": 0}).to_list(5000)
    beds_total = sum(int(r.get("beds_total", 0)) for r in rooms)
    beds_occ = sum(int(r.get("beds_occupied", 0)) for r in rooms)
    labels = last_n_month_labels(6)
    month_index = {lb: i for i, lb in enumerate(labels)}
    revenue_series = [{"month": lb, "revenue": 0.0} for lb in labels]
    pays = await db.payments.find({"status": "paid"}, {"_id": 0, "paid_date": 1, "amount": 1}).to_list(20000)
    for p in pays:
        pd = p.get("paid_date") or ""
        try:
            lb = month_label(date.fromisoformat(pd[:10]))
            if lb in month_index:
                revenue_series[month_index[lb]]["revenue"] += float(p.get("amount", 0))
        except (ValueError, TypeError):
            continue
    bookings = await db.bookings.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)
    complaints = await db.complaints.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return {
        "users_total": len(users),
        "users_by_role": by_role,
        "properties_total": len(props),
        "properties_active": sum(1 for p in props if p.get("status") == "active"),
        "properties_pending": sum(1 for p in props if p.get("status") == "pending_review"),
        "kyc_pending": await db.owner_kyc.count_documents({"status": "pending"}),
        "rooms_total": len(rooms),
        "beds_total": beds_total,
        "beds_occupied": beds_occ,
        "occupancy": round(beds_occ / beds_total * 100) if beds_total else 0,
        "revenue_series": revenue_series,
        "collected_total": round(sum(float(p.get("amount", 0)) for p in pays), 2),
        "pending_payments": await db.payments.count_documents({"status": {"$in": ["pending", "overdue"]}}),
        "bookings": {"total": len(bookings), "new": sum(1 for b in bookings if b.get("status") == "new"),
                     "approved": sum(1 for b in bookings if b.get("status") == "approved"),
                     "rejected": sum(1 for b in bookings if b.get("status") == "rejected")},
        "complaints": {"total": len(complaints),
                       "open": sum(1 for c in complaints if c.get("status") in ("open", "in_progress")),
                       "resolved": sum(1 for c in complaints if c.get("status") in ("resolved", "closed"))},
        "recent_bookings": bookings[:8],
        "recent_complaints": complaints[:8],
        "recent_users": sorted(
            [{"full_name": u.get("full_name", ""), "email": u.get("email", ""),
              "role": effective_role(u.get("role")), "joined_at": u.get("joined_at", "")} for u in users],
            key=lambda x: x.get("joined_at") or "", reverse=True)[:8],
    }


class RoleIn(BaseModel):
    role: str


@router.get("/admin/users")
async def list_users(admin: dict = Depends(require_role("admin"))):
    people = await db.users.find(IN_ENV, {"_id": 0}).to_list(2000)
    return {
        "roles": [r for r in ROLES if RANK[r] <= RANK[admin["role"]]],
        "users": sorted(
            [{**{k: p.get(k, "") for k in ("user_id", "full_name", "email", "phone", "joined_at", "env")},
              "role": effective_role(p.get("role"))} for p in people],
            key=lambda x: x.get("joined_at") or "", reverse=True),
    }


@router.patch("/admin/users/{user_id}/role")
async def set_role(user_id: str, body: RoleIn, admin: dict = Depends(require_role("admin"))):
    if body.role not in ROLES or RANK[body.role] > RANK[admin["role"]]:
        raise HTTPException(status_code=403, detail="Not allowed")
    target = await db.users.find_one({"user_id": user_id, **IN_ENV}, {"_id": 0})
    if target is None:
        raise HTTPException(status_code=404, detail="Not found")
    if (effective_role(target.get("role")) == "admin" and body.role != "admin"
            and await db.users.count_documents({"role": "admin", **IN_ENV}) <= 1):
        raise HTTPException(status_code=409, detail="Keep at least one admin")
    await db.users.update_one({"user_id": user_id}, {"$set": {"role": body.role}})
    return {"user_id": user_id, "role": body.role}


@router.get("/admin/properties")
async def all_properties(admin: dict = Depends(require_role("admin"))):
    props = await db.properties.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    out = []
    for p in props:
        rooms = await db.rooms.find({"property_id": p["id"]}, {"_id": 0}).to_list(500)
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
@atomic
async def set_property_status(property_id: str, body: PropertyStatusIn,
                              admin: dict = Depends(require_role("admin"))):
    if body.status not in ("active", "suspended"):
        raise HTTPException(status_code=422, detail="status must be active|suspended")
    if body.status=="active" and not eligible({**(await db.properties.find_one({"id":property_id}) or {}),"status":"active"}):
        raise HTTPException(409,"Verification expired")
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
    await db.properties.update_one({"id": property_id}, {"$set": {"status": status, "reviewed_at": now,
                                                                  "review_note": "" if approve else reason.strip()}})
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
@atomic
async def approve_property(property_id: str, admin: dict = Depends(require_role("admin"))):
    guard_manual()
    return await _decide_property(property_id, True, "")


@router.post("/admin/properties/{property_id}/reject")
@atomic
async def reject_property(property_id: str, body: ReviewIn, admin: dict = Depends(require_role("admin"))):
    guard_manual()
    return await _decide_property(property_id, False, body.reason)
