"""Properties: public marketplace listing/detail + owner CRUD."""

import re

from fastapi import APIRouter, Depends, HTTPException, Query

from lib.authz import current_member, not_found, owner_member
from lib.db import db
from lib.notify import notify, notify_admins
from lib.util import now_iso
from models.nexus import Property, PropertyIn, Room
from routers.kyc import PHONE_RE, PIN_RE, assert_own_files

router = APIRouter()

CITIES = ["Kolkata", "Delhi", "Mumbai", "Bangalore", "Pune", "Hyderabad", "Kota", "Chennai", "Jaipur"]


def card_view(p: dict) -> dict:
    return {
        "id": p["id"],
        "name": p.get("name", ""),
        "type": p.get("type", "hostel"),
        "city": p.get("city", ""),
        "address": p.get("address", ""),
        "amenities": p.get("amenities", []),
        "images": p.get("images", []),
        "rating": p.get("rating", 4.5),
        "reviews_count": p.get("reviews_count", 0),
        "price_from": p.get("base_price", 0) or 0,
        "owner_name": p.get("owner_name", ""),
        "meals_available": p.get("meals_available", True),
        "gender_policy": p.get("gender_policy", "any"),
        "status": p.get("status", "active"),
        "recommended_for": p.get("recommended_for", "students"),
        "state": p.get("state", ""),
        "district": p.get("district", ""),
        "pincode": p.get("pincode", ""),
        "lat": p.get("lat"),
        "lng": p.get("lng"),
    }


def full_view(p: dict) -> dict:
    """Listing detail incl. location + contact (documents never included)."""
    return {**card_view(p), **{k: p.get(k, d) for k, d in (
        ("description", ""), ("landmark", ""), ("lat", None), ("lng", None), ("maps_url", ""),
        ("contact_name", ""), ("contact_phone", ""), ("contact_email", ""), ("room_configs", []))}}


async def attach_price_from(props: list[dict]) -> list[dict]:
    """price_from = cheapest active room rent, else the owner-set base price."""
    if not props:
        return props
    ids = [p["id"] for p in props]
    rooms = await db.rooms.find(
        {"property_id": {"$in": ids}, "status": "active"}, {"_id": 0, "property_id": 1, "rent_amount": 1}
    ).to_list(2000)
    min_rent: dict[str, float] = {}
    for r in rooms:
        pid = r["property_id"]
        min_rent[pid] = min(min_rent.get(pid, float("inf")), float(r.get("rent_amount") or 0))
    for p in props:
        cheapest = min_rent.get(p["id"])
        p["price_from"] = round(cheapest, 2) if cheapest else (p.get("base_price") or 0)
    return props


@router.get("/properties")
async def list_properties(
    city: str | None = None,
    search: str | None = None,
    limit: int = Query(default=24, le=100),
    min_price: float | None = Query(default=None, ge=0),
    max_price: float | None = Query(default=None, ge=0),
    property_type: str | None = None,
    gender: str | None = None,
    meals: bool | None = None,
    amenities: list[str] | None = Query(default=None),
):
    q: dict = {"status": "active"}
    if city and city != "All Cities":
        q["city"] = {"$regex": re.escape(city), "$options": "i"}
    if property_type and property_type != "all": q["type"] = property_type
    if gender and gender != "any": q["gender_policy"] = gender
    if meals is not None: q["meals_available"] = meals
    if amenities: q["amenities"] = {"$all": amenities}
    if search:
        rx = {"$regex": re.escape(search), "$options": "i"}
        q["$or"] = [{"name": rx}, {"city": rx}, {"address": rx}, {"description": rx}]
    docs = await db.properties.find(q, {"_id": 0}).sort("rating", -1).to_list(limit)
    docs = await attach_price_from(docs)
    if min_price is not None: docs = [p for p in docs if float(p.get("price_from") or 0) >= min_price]
    if max_price is not None: docs = [p for p in docs if float(p.get("price_from") or 0) <= max_price]
    return [card_view(p) for p in docs]


@router.get("/properties/cities")
async def list_cities():
    used = await db.properties.distinct("city", {"status": "active"})
    ordered = [c for c in CITIES if c in used] + [c for c in used if c not in CITIES]
    return ordered


@router.get("/properties/{property_id}")
async def property_detail(property_id: str):
    p = await db.properties.find_one({"id": property_id, "status": "active"}, {"_id": 0})
    if not p:
        raise not_found()
    rooms = await db.rooms.find(
        {"property_id": property_id, "status": "active"}, {"_id": 0}
    ).sort([("floor", 1), ("room_number", 1)]).to_list(500)
    for r in rooms:
        r["beds_left"] = max(0, r.get("beds_total", 0) - r.get("beds_occupied", 0))
    p = (await attach_price_from([p]))[0]
    total_beds = sum(r.get("beds_total", 0) for r in rooms)
    occupied = sum(r.get("beds_occupied", 0) for r in rooms)
    return {**full_view(p), "rooms": rooms,
            "occupancy": round(occupied / total_beds * 100) if total_beds else 0,
            "owner_name": p.get("owner_name", ""), "owner_id": p.get("owner_id", "")}


# ---- owner ------------------------------------------------------------------

@router.get("/owner/properties")
async def my_properties(member: dict = Depends(owner_member)):
    if member["role"] not in ("owner", "admin"):
        raise HTTPException(status_code=403, detail="Owners only")
    q = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    docs = await db.properties.find(q, {"_id": 0}).sort("created_at", -1).to_list(200)
    docs = await attach_price_from(docs)
    out = []
    for p in docs:
        rooms = await db.rooms.find({"property_id": p["id"]}, {"_id": 0}).to_list(500)
        total = sum(r.get("beds_total", 0) for r in rooms)
        occ = sum(r.get("beds_occupied", 0) for r in rooms)
        out.append({**full_view(p), "review_note": p.get("review_note", ""),
                    "rooms_count": len(rooms), "beds_total": total, "beds_occupied": occ,
                    "occupancy": round(occ / total * 100) if total else 0})
    return out


def _validate(body: PropertyIn, creating: bool) -> None:
    errs = []
    if not body.state or not body.address.strip():
        errs.append("full address with state")
    if not PIN_RE.match(body.pincode.strip()):
        errs.append("6-digit PIN code")
    if body.lat is None or body.lng is None:
        errs.append("location pin on the map")
    if not body.docs.ownership_doc:
        errs.append("property ownership / rent agreement document")
    if not body.docs.business_doc:
        errs.append("GST certificate or trade licence")
    if not PHONE_RE.match(body.contact_phone.strip()):
        errs.append("valid contact phone")
    if not body.images:
        errs.append("at least one photo")
    if creating and not body.room_configs:
        errs.append("at least one room type with price")
    for rc in body.room_configs:
        if rc.price_max is not None and rc.price_max < rc.price:
            errs.append(f"{rc.label or rc.room_type}: max price must be ≥ min price")
    if errs:
        raise HTTPException(status_code=422, detail="Please add: " + "; ".join(errs))


async def _check_files(member: dict, body: PropertyIn) -> None:
    d = body.docs
    await assert_own_files(member["user_id"], [d.ownership_doc, d.business_doc, d.noc_doc], {"property_doc"})
    img_ids = [u.rsplit("/", 1)[-1] for u in body.images if u.startswith("/api/public/images/")]
    await assert_own_files(member["user_id"], img_ids, {"property_image"})


def _generate_rooms(property_id: str, configs) -> list[dict]:
    rooms = []
    for floor, rc in enumerate(configs, start=1):
        for n in range(1, rc.rooms_count + 1):
            rooms.append(Room(property_id=property_id, room_number=f"{floor}{n:02d}", room_type=rc.room_type,
                              floor=floor, beds_total=rc.beds_per_room, rent_amount=rc.price,
                              created_at=now_iso()).model_dump())
    return rooms


@router.post("/owner/properties", response_model=Property)
async def create_property(body: PropertyIn, member: dict = Depends(owner_member)):
    if member["role"] != "admin" and member.get("kyc_status") != "verified":
        raise HTTPException(status_code=403, detail="Complete your profile verification before adding a property")
    _validate(body, creating=True)
    await _check_files(member, body)
    prop = Property(
        **{**body.model_dump(), "base_price": min(rc.price for rc in body.room_configs)},
        owner_id=member["user_id"],
        owner_name=member.get("full_name") or "Property Owner",
        status="active" if member["role"] == "admin" else "pending_review",
        created_at=now_iso(), submitted_at=now_iso(),
    )
    await db.properties.insert_one(prop.model_dump())
    rooms = _generate_rooms(prop.id, body.room_configs)
    if rooms:
        await db.rooms.insert_many(rooms)
    if prop.status == "pending_review":
        await notify(member["user_id"], "Property submitted for review", f"{prop.name} will go live once our team verifies its documents.",
                     f"/owner/properties/{prop.id}", "info")
        await notify_admins("New property to review", f"{prop.name}, {prop.city} by {prop.owner_name}", "/admin?tab=properties")
    return prop


async def _own_property(member: dict, property_id: str) -> dict:
    q: dict = {"id": property_id}
    if member["role"] != "admin":
        q["owner_id"] = member["user_id"]
    p = await db.properties.find_one(q, {"_id": 0})
    if not p:
        raise not_found()
    return p


@router.get("/owner/properties/{property_id}")
async def owner_property_detail(property_id: str, member: dict = Depends(owner_member)):
    p = await _own_property(member, property_id)
    rooms = await db.rooms.find({"property_id": property_id}, {"_id": 0}).sort(
        [("floor", 1), ("room_number", 1)]).to_list(500)
    total = sum(r.get("beds_total", 0) for r in rooms)
    occ = sum(r.get("beds_occupied", 0) for r in rooms)
    stays = await db.stays.find({"property_id": property_id, "status": "active"}, {"_id": 0}).to_list(200)
    return {**full_view(p), "docs": p.get("docs", {}), "review_note": p.get("review_note", ""),
            "rooms": rooms, "rooms_count": len(rooms), "beds_total": total, "beds_occupied": occ,
            "occupancy": round(occ / total * 100) if total else 0,
            "tenants_count": len(stays), "owner_id": p.get("owner_id")}


@router.patch("/owner/properties/{property_id}", response_model=Property)
async def update_property(property_id: str, body: PropertyIn, member: dict = Depends(owner_member)):
    cur = await _own_property(member, property_id)
    _validate(body, creating=False)
    await _check_files(member, body)
    upd = {**body.model_dump(exclude={"room_configs"}), "owner_name": member.get("full_name") or "Property Owner"}
    if cur.get("status") == "rejected":  # editing a rejected listing re-submits it
        upd.update(status="pending_review", submitted_at=now_iso())
        await notify_admins("Property re-submitted", f"{body.name} was updated after rejection", "/admin?tab=properties")
    await db.properties.update_one({"id": property_id}, {"$set": upd})
    doc = await db.properties.find_one({"id": property_id}, {"_id": 0})
    return Property(**doc)


@router.delete("/owner/properties/{property_id}")
async def delete_property(property_id: str, member: dict = Depends(owner_member)):
    await _own_property(member, property_id)
    active = await db.stays.count_documents({"property_id": property_id, "status": "active"})
    if active:
        raise HTTPException(status_code=409, detail="Property has active tenants — move them out first")
    await db.rooms.delete_many({"property_id": property_id})
    await db.properties.delete_one({"id": property_id})
    return {"ok": True}
