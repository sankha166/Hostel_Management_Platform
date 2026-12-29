"""Properties: public marketplace listing/detail + owner CRUD."""

import asyncio
from collections import Counter, defaultdict
import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query

from lib.authz import current_member, not_found, owner_member
from lib.db import db
from lib.inventory import quote, bed_map, category, reserved
from lib.kyc_validation import PHONE_RE, PIN_RE
from lib.notify import notify, notify_admins
from lib.util import now_iso, today_iso
from models.nexus import Property, PropertyIn, Room, RoomConfig
from pydantic import BaseModel, Field
from lib.inventory import require_empty, sync_rooms
from routers.kyc import assert_own_files

router = APIRouter()

CITIES = ["Kolkata", "Delhi", "Mumbai", "Bangalore", "Pune", "Hyderabad", "Kota", "Chennai", "Jaipur"]


async def attach_contacts(props: list[dict]) -> None:
    """Only publish the listing phone and the host's explicitly shared WhatsApp."""
    ids = list({p["owner_id"] for p in props if p.get("owner_id")})
    if not ids:
        return
    owners = await db.users.find(
        {"user_id": {"$in": ids}}, {"user_id": 1, "public_whatsapp": 1}
    ).to_list(None)
    public = {u["user_id"]: u.get("public_whatsapp", "") for u in owners}
    for prop in props:
        prop["contact_whatsapp"] = public.get(prop.get("owner_id"), "")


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
        "price_from": p.get("price_from", p.get("base_price", 0)) or 0,
        "owner_name": p.get("owner_name", ""),
        "contact_phone": p.get("contact_phone", ""),
        "contact_whatsapp": p.get("contact_whatsapp", ""),
        "meals_available": p.get("meals_available", True),
        "gender_policy": p.get("gender_policy", "any"),
        "status": p.get("status", "active"),
        "recommended_for": p.get("recommended_for", "students"),
        "state": p.get("state", ""),
        "district": p.get("district", ""),
        "pincode": p.get("pincode", ""),
        "lat": p.get("lat"),
        "lng": p.get("lng"),
        "occupancy_types": p.get("occupancy_types", []),
        "beds_available": p.get("beds_available", 0),
    }


def full_view(p: dict) -> dict:
    """Listing detail incl. location + contact (documents never included)."""
    return {
        **card_view(p),
        **{
            k: p.get(k, d)
            for k, d in (
                ("description", ""),
                ("landmark", ""),
                ("lat", None),
                ("lng", None),
                ("maps_url", ""),
                ("contact_name", ""),
                ("contact_email", ""),
                ("room_configs", []),
            )
        },
    }


async def attach_price_from(props: list[dict]) -> list[dict]:
    """Attach live room prices, occupancy types, amenity tags and available beds."""
    if not props:
        return props
    ids = [p["id"] for p in props]
    rooms = db.rooms.find(
        {"property_id": {"$in": ids}, "status": "active"},
        {
            "_id": 0,
            "id": 1,
            "property_id": 1,
            "rent_amount": 1,
            "label": 1,
            "room_type": 1,
            "beds_total": 1,
            "beds_occupied": 1,
            "amenities": 1,
        },
    ).to_list(None)
    rows, holds = await asyncio.gather(rooms, reserved(ids, db))
    return apply_inventory(props, rows, holds)


def apply_inventory(props, rooms, holds):
    """Use the same availability snapshot for prices, filters and property details."""
    min_rent: dict[str, float] = {}
    room_types: dict[str, set[str]] = {}
    available_beds: dict[str, int] = {}
    room_amenities: dict[str, set[str]] = {}
    by_id = {p["id"]: p for p in props}
    for r in rooms:
        pid = r["property_id"]
        if r.get("beds_occupied", 0) + holds[r["id"]] >= r.get("beds_total", 0):
            continue
        min_rent[pid] = min(min_rent.get(pid, float("inf")), quote(by_id[pid], r)["rent_amount"])
        if r.get("room_type"):
            room_types.setdefault(pid, set()).add(r["room_type"])
        available_beds[pid] = available_beds.get(pid, 0) + max(
            0, int(r.get("beds_total", 0)) - int(r.get("beds_occupied", 0)) - holds[r["id"]]
        )
        room_amenities.setdefault(pid, set()).update(a for a in r.get("amenities", []) if a)
    for p in props:
        cheapest = min_rent.get(p["id"])
        p["price_from"] = round(cheapest, 2) if cheapest else (p.get("base_price") or 0)
        p["occupancy_types"] = sorted(room_types.get(p["id"], set()))
        p["beds_available"] = available_beds.get(p["id"], 0)
        p["amenities"] = sorted(
            set(p.get("amenities", [])) | room_amenities.get(p["id"], set()), key=str.casefold
        )
    return props


@router.get("/properties/facets")
async def property_search_facets():
    """Return filter options derived from active listings and their live rooms."""
    props = await db.properties.find(
        {"status": "active", "listed": {"$ne": False}}, {"city": 1, "amenities": 1}
    ).to_list(5000)
    props = await attach_price_from(props)
    cities = {p.get("city", "").strip() for p in props if p.get("city", "").strip()}
    return {
        "cities": sorted(cities, key=str.casefold),
        "amenities": sorted({a for p in props for a in p.get("amenities", [])}, key=str.casefold),
        "occupancy_types": sorted({t for p in props for t in p.get("occupancy_types", [])}),
    }


@router.get("/properties/search")
async def search_properties(
    city: str | None = None,
    area: str | None = None,
    pincode: str | None = None,
    search: str | None = None,
    min_price: float | None = Query(default=None, ge=0),
    max_price: float | None = Query(default=None, ge=0),
    property_type: Literal["hostel", "pg", "coliving", "apartment"] | None = None,
    amenities: list[str] = Query(default=[]),
    gender_policy: Literal["male", "female"] | None = None,
    occupancy_type: Literal["single", "double", "triple", "custom"] | None = None,
    meals_available: bool | None = None,
    min_rating: float | None = Query(default=None, ge=0, le=5),
    sort: Literal["recommended", "price-low", "price-high", "rating"] = "recommended",
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=24, ge=1, le=100),
):
    """Search active listings using real property and room inventory data."""
    if min_price is not None and max_price is not None and min_price > max_price:
        raise HTTPException(status_code=422, detail="Minimum price cannot exceed maximum price")
    clauses: list[dict] = [{"status": "active", "listed": {"$ne": False}}]
    if city and city.strip():
        clauses.append({"city": {"$regex": re.escape(city.strip()), "$options": "i"}})
    if area and area.strip():
        rx = {"$regex": re.escape(area.strip()), "$options": "i"}
        clauses.append({"$or": [{"address": rx}, {"landmark": rx}, {"district": rx}]})
    if pincode and pincode.strip():
        clauses.append({"pincode": {"$regex": f"^{re.escape(pincode.strip())}"}})
    if search and search.strip():
        rx = {"$regex": re.escape(search.strip()), "$options": "i"}
        clauses.append(
            {"$or": [{"name": rx}, {"city": rx}, {"address": rx}, {"landmark": rx}, {"description": rx}]}
        )
    if property_type:
        clauses.append({"type": property_type})
    if gender_policy in {"male", "female"}:
        clauses.append({"gender_policy": {"$in": [gender_policy, "any"]}})
    if meals_available is not None:
        clauses.append({"meals_available": meals_available})
    if min_rating is not None:
        clauses.append({"rating": {"$gte": min_rating}})

    query = clauses[0] if len(clauses) == 1 else {"$and": clauses}
    props = await db.properties.find(query, {"_id": 0}).to_list(5000)
    props = await attach_price_from(props)
    required_amenities = {a.casefold() for a in amenities if a.strip()}
    props = [
        p
        for p in props
        if (min_price is None or p["price_from"] >= min_price)
        and (max_price is None or p["price_from"] <= max_price)
        and required_amenities.issubset({a.casefold() for a in p["amenities"]})
        and (not occupancy_type or occupancy_type in p["occupancy_types"])
    ]

    if sort == "price-low":
        props.sort(key=lambda p: (p["price_from"], -p.get("rating", 0), p.get("name", "").casefold()))
    elif sort == "price-high":
        props.sort(key=lambda p: (-p["price_from"], -p.get("rating", 0), p.get("name", "").casefold()))
    elif sort == "rating":
        props.sort(
            key=lambda p: (-p.get("rating", 0), -p.get("reviews_count", 0), p.get("name", "").casefold())
        )
    else:
        props.sort(
            key=lambda p: (-p.get("rating", 0), -p.get("reviews_count", 0), p.get("name", "").casefold())
        )
    total = len(props)
    items = props[offset : offset + limit]
    await attach_contacts(items)
    return {"items": [card_view(p) for p in items], "total": total}


@router.get("/properties")
async def list_properties(
    city: str | None = None,
    search: str | None = None,
    limit: int = Query(default=24, le=100),
):
    q: dict = {"status": "active", "listed": {"$ne": False}}
    if city and city != "All Cities":
        q["city"] = city
    if search:
        rx = {"$regex": re.escape(search), "$options": "i"}
        q["$or"] = [{"name": rx}, {"city": rx}, {"address": rx}, {"description": rx}]
    docs = await db.properties.find(q, {"_id": 0}).sort("rating", -1).to_list(limit)
    await asyncio.gather(attach_price_from(docs), attach_contacts(docs))
    return [card_view(p) for p in docs]


@router.get("/properties/cities")
async def list_cities():
    used = await db.properties.distinct("city", {"status": "active", "listed": {"$ne": False}})
    ordered = [c for c in CITIES if c in used] + [c for c in used if c not in CITIES]
    return ordered


@router.get("/properties/{property_id}")
async def property_detail(property_id: str):
    p = await db.properties.find_one(
        {"id": property_id, "status": "active", "listed": {"$ne": False}}, {"_id": 0}
    )
    if not p:
        raise not_found()
    rooms, holds, reviews, _ = await asyncio.gather(
        db.rooms.find({"property_id": property_id, "status": "active"}, {"_id": 0})
        .sort([("floor", 1), ("room_number", 1)]).to_list(None),
        reserved([property_id], db),
        db.stay_reviews.find(
            {"property_id": property_id}, {"rating": 1, "comment": 1, "updated_at": 1, "id": 0}
        ).sort("updated_at", -1).to_list(10),
        attach_contacts([p]),
    )
    apply_inventory([p], rooms, holds)
    for r in rooms:
        r.update(quote(p, r))
        r["beds_left"] = max(0, r.get("beds_total", 0) - r.get("beds_occupied", 0) - holds[r["id"]])
    total_beds = sum(r.get("beds_total", 0) for r in rooms)
    occupied = sum(r.get("beds_occupied", 0) for r in rooms)
    groups = {}
    for r in rooms:
        if not r["beds_left"]:
            continue
        k = category(r)
        item = groups.setdefault(
            k,
            dict(
                label=k,
                room_type=r["room_type"],
                rent_amount=r["rent_amount"],
                max_price=r["rent_amount"],
                deposit_amount=r["deposit_amount"],
                beds_left=0,
                discount=r["discount"],
                discount_target=r["discount_target"],
            ),
        )
        item["beds_left"] += r["beds_left"]
        item["rent_amount"] = min(item["rent_amount"], r["rent_amount"])
        item["max_price"] = max(item["max_price"], r["rent_amount"])
    if groups:
        p["price_from"] = min(x["rent_amount"] for x in groups.values())
    return {
        **full_view(p),
        "rooms": list(groups.values()),
        "reviews": reviews,
        "room_configs": [],
        "house_rules": p.get("rules", {}).get("house_rules", []),
        "business_date": today_iso(),
        "quick": p.get("rules", {}).get("quick", False),
        "occupancy": round(occupied / total_beds * 100) if total_beds else 0,
        "owner_name": p.get("owner_name", ""),
        "owner_id": p.get("owner_id", ""),
    }


# ---- owner ------------------------------------------------------------------


@router.get("/owner/properties")
async def my_properties(member: dict = Depends(owner_member)):
    if member["role"] not in ("owner", "admin"):
        raise HTTPException(status_code=403, detail="Owners only")
    q = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    docs = await db.properties.find(q, {"_id": 0}).sort("created_at", -1).to_list(200)
    if not docs:
        return []
    ids = [p["id"] for p in docs]
    scope = {"property_id": {"$in": ids}}
    # Fetch once per collection, even when an owner has many properties.
    inventory, holds, payments = await asyncio.gather(
        db.rooms.find(scope).to_list(None),
        reserved(ids, db),
        db.payments.find({**scope, "status": {"$in": ["paid", "pending", "overdue"]}},
                         {"property_id": 1, "status": 1, "amount": 1}).to_list(None),
    )
    apply_inventory(docs, [r for r in inventory if r.get("status") == "active"], holds)
    by_property, ledgers = defaultdict(list), defaultdict(list)
    for room in inventory:
        by_property[room["property_id"]].append(room)
    for payment in payments:
        ledgers[payment["property_id"]].append(payment)
    out = []
    for p in docs:
        rooms = by_property[p["id"]]
        ledger = ledgers[p["id"]]
        total = sum(r.get("beds_total", 0) for r in rooms)
        occ = sum(r.get("beds_occupied", 0) for r in rooms)
        out.append(
            {
                **full_view(p),
                "listed": p.get("listed", True),
                "collected": sum(x["amount"] for x in ledger if x["status"] == "paid"),
                "due": sum(x["amount"] for x in ledger if x["status"] in ("pending", "overdue")),
                "review_note": p.get("review_note", ""),
                "rooms_count": len(rooms),
                "beds_total": total,
                "beds_occupied": occ,
                "occupancy": round(occ / total * 100) if total else 0,
            }
        )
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
            rooms.append(
                Room(
                    property_id=property_id,
                    room_number=f"{floor}{n:02d}",
                    room_type=rc.room_type,
                    label=rc.label,
                    floor=floor,
                    beds_total=rc.beds_per_room,
                    rent_amount=rc.price,
                    created_at=now_iso(),
                ).model_dump()
            )
    return rooms


@router.post("/owner/properties", response_model=Property)
async def create_property(body: PropertyIn, member: dict = Depends(owner_member)):
    if member["role"] != "admin" and member.get("kyc_status") != "verified":
        raise HTTPException(
            status_code=403, detail="Complete your profile verification before adding a property"
        )
    _validate(body, creating=True)
    await _check_files(member, body)
    prop = Property(
        **{**body.model_dump(), "base_price": min(rc.price for rc in body.room_configs)},
        owner_id=member["user_id"],
        owner_name=member.get("full_name") or "Property Owner",
        status="active" if member["role"] == "admin" else "pending_review",
        created_at=now_iso(),
        submitted_at=now_iso(),
    )
    await db.properties.insert_one(prop.model_dump())
    rooms = _generate_rooms(prop.id, body.room_configs)
    if rooms:
        await db.rooms.insert_many(rooms)
    if prop.status == "pending_review":
        await notify(
            member["user_id"],
            "Property submitted for review",
            f"{prop.name} will go live once our team verifies its documents.",
            f"/owner/properties/{prop.id}",
            "info",
        )
        await notify_admins(
            "New property to review",
            f"{prop.name}, {prop.city} by {prop.owner_name}",
            "/admin?tab=properties",
        )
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
    scope = {"property_id": property_id}
    rooms, stays, requests = await asyncio.gather(
        db.rooms.find(scope).sort([("floor", 1), ("room_number", 1)]).to_list(None),
        db.stays.find({**scope, "status": {"$ne": "checked_out"}}).to_list(None),
        db.bookings.find({**scope, "status": {"$in": ["invited", "holding", "new"]}},
                         {"room_id": 1, "status": 1, "deposit_paid": 1}).to_list(None),
    )
    total = sum(r.get("beds_total", 0) for r in rooms)
    occ = sum(r.get("beds_occupied", 0) for r in rooms)
    holds = Counter(b.get("room_id") for b in requests if b["status"] in ("invited", "holding"))
    pending = sum(1 for b in requests if b["status"] == "new" or (b["status"] == "holding" and b.get("deposit_paid")))
    for r in rooms:
        r["beds_left"] = max(0, r["beds_total"] - r["beds_occupied"] - holds[r["id"]])
        r["beds"] = bed_map(r, stays)
        r["quote"] = quote(p, r)
    p["price_from"] = min((r["quote"]["rent_amount"] for r in rooms if r["status"] == "active"), default=0)
    return {
        **full_view(p),
        "listed": p.get("listed", True),
        "rules": p.get("rules", {}),
        "docs": p.get("docs", {}),
        "review_note": p.get("review_note", ""),
        "rooms": rooms,
        "rooms_count": len(rooms),
        "beds_total": total,
        "beds_occupied": occ,
        "occupancy": round(occ / total * 100) if total else 0,
        "tenants_count": len(stays),
        "pending_requests": pending,
        "owner_id": p.get("owner_id"),
    }


class CategoryEdit(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    original: dict[str, tuple[float, int]] = Field(min_length=1, max_length=5000)
    price: float | None = Field(default=None, ge=0.01, le=10000000, allow_inf_nan=False)
    beds: int | None = Field(default=None, ge=1, le=8)


class PropertyEdit(PropertyIn):
    category_edits: list[CategoryEdit] = Field(default_factory=list, max_length=500)
    additions: list[RoomConfig] = Field(default_factory=list, max_length=10)


async def edit_inventory(pid, body: PropertyEdit):
    """Only explicit category edits change inventory. Never rebuild occupied rooms from a wizard."""
    if not body.category_edits and not body.additions:
        return
    rooms = await db.rooms.find({"property_id": pid}).to_list(None)
    for change in body.category_edits:
        group = [r for r in rooms if category(r) == change.name]
        if {r["id"]: (r["rent_amount"], r["beds_total"]) for r in group} != change.original:
            raise HTTPException(409, "Rooms or rates changed. Refresh and review the latest inventory.")
        update = {}
        if change.price is not None:
            update["rent_amount"] = round(change.price, 2)
        if change.beds is not None:
            for r in group:
                if r["room_type"] != "custom":
                    raise HTTPException(422, "Only custom room capacities can change")
                if r["beds_total"] != change.beds:
                    await require_empty(r)
            update["beds_total"] = change.beds
        if update:
            await db.rooms.update_many(
                {"property_id": pid, "id": {"$in": list(change.original)}}, {"$set": update}
            )
    numbers = {r["room_number"] for r in rooms}
    added = []
    for cfg in body.additions:
        beds = {"single": 1, "double": 2, "triple": 3}.get(cfg.room_type, cfg.beds_per_room)
        if cfg.room_type == "custom" and not cfg.label:
            raise HTTPException(422, "Name the custom room type")
        number = 101
        for _ in range(cfg.rooms_count):
            while str(number) in numbers:
                number += 1
            numbers.add(str(number))
            added.append(
                Room(
                    property_id=pid,
                    room_number=str(number),
                    room_type=cfg.room_type,
                    label=cfg.label,
                    beds_total=beds,
                    rent_amount=cfg.price,
                    floor=number // 100,
                    created_at=now_iso(),
                ).model_dump()
            )
    if added:
        await db.rooms.insert_many(added)
    await sync_rooms(pid)


@router.patch("/owner/properties/{property_id}", response_model=Property)
async def update_property(property_id: str, body: PropertyEdit, member: dict = Depends(owner_member)):
    async with db.atomic(property_id):
        cur = await _own_property(member, property_id)
        locked = {
            "address",
            "city",
            "district",
            "state",
            "pincode",
            "lat",
            "lng",
            "landmark",
            "maps_url",
            "docs",
        }
        original = Property(**cur).model_dump()
        if any(original[k] != v for k, v in body.model_dump(include=locked).items()):
            raise HTTPException(409, "The registered location and verification documents cannot be changed.")
        if not body.name.strip():
            raise HTTPException(422, "Enter the property name")
        if body.contact_phone != cur.get("contact_phone", "") and not PHONE_RE.match(
            body.contact_phone.strip()
        ):
            raise HTTPException(422, "Check the phone number")
        if body.images != cur.get("images", []):
            if not body.images:
                raise HTTPException(422, "Keep at least one photo")
            await _check_files(member, body)
        await edit_inventory(property_id, body)
        upd = {
            **body.model_dump(exclude=locked | {"room_configs", "base_price", "category_edits", "additions"}),
            "owner_name": member.get("full_name") or "Property Owner",
        }
        if cur.get("status") == "rejected":  # editing a rejected listing re-submits it
            upd.update(status="pending_review", submitted_at=now_iso())
            await notify_admins(
                "Property re-submitted", f"{body.name} was updated after rejection", "/admin?tab=properties"
            )
        await db.properties.update_one({"id": property_id}, {"$set": upd})
        for collection in (db.stays, db.bookings, db.conversations, db.payments):
            await collection.update_many(
                {"property_id": property_id, "status": {"$ne": "paid"}},
                {"$set": {"property_name": body.name}},
            )
        doc = await db.properties.find_one({"id": property_id}, {"_id": 0})
        return Property(**doc)


@router.delete("/owner/properties/{property_id}")
async def delete_property(property_id: str, member: dict = Depends(owner_member)):
    async with db.atomic(property_id):
        await _own_property(member, property_id)
        active = await db.stays.count_documents({"property_id": property_id, "status": "active"})
        if await db.payments.find_one(
            {"property_id": property_id, "manual": True, "receipt_file": {"$exists": False}}
        ) or await db.complaints.find_one(
            {"property_id": property_id, "status": {"$in": ["open", "in_progress"]}}
        ):
            raise HTTPException(409, "Resolve maintenance tickets and issue missing receipts first.")
        if await db.bookings.find_one(
            {"property_id": property_id, "status": {"$in": ["new", "invited", "holding"]}}
        ) or await db.payments.find_one(
            {"property_id": property_id, "status": {"$in": ["pending", "overdue"]}}
        ):
            raise HTTPException(409, "Resolve open bookings, invitations and unpaid charges before deletion.")
        if (
            active
            or await db.stays.find_one({"property_id": property_id, "status": "notice_given"})
            or await db.rooms.find_one({"property_id": property_id, "beds_occupied": {"$gt": 0}})
        ):
            raise HTTPException(status_code=409, detail="Property has active tenants — move them out first")
        await db.rooms.delete_many({"property_id": property_id})
        await db.properties.delete_one({"id": property_id})
        return {"ok": True}
