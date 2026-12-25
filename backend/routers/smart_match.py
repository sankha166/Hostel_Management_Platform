"""Smart Match — Phase-1 rules-based intelligence (hard filters + preference
scoring + light intelligence signals), explainable reasoning on every result."""

import math

from fastapi import APIRouter, Depends, Query

from lib.authz import current_member
from lib.db import db
from lib.inventory import quote,reserved,category
from models.nexus import Recommendation, SmartPrefs

router = APIRouter()


async def _score_rooms(prefs: SmartPrefs, property_filter: dict | None = None, limit: int = 6) -> list[Recommendation]:
    room_q: dict = {"status": "active"}
    if property_filter:
        room_q["property_id"] = property_filter
    rooms = await db.rooms.find(room_q, {"_id": 0}).to_list(2000)
    if not rooms:
        return []
    prop_ids = list({r["property_id"] for r in rooms})
    props = {p["id"]: p for p in await db.properties.find(
        {"id": {"$in": prop_ids}, "status": "active","listed":{"$ne":False}}, {"_id": 0}).to_list(500)}

    # intelligence signals per property (Phase-2 heuristics over available data)
    complaints: dict[str, int] = {}
    async for c in db.complaints.find({"category": {"$exists": True}}, {"_id": 0, "property_id": 1}):
        complaints[c.get("property_id", "")] = complaints.get(c.get("property_id", ""), 0) + 1

    holds=await reserved(prop_ids)
    results: list[Recommendation] = []
    for r in rooms:
        p = props.get(r["property_id"])
        if not p:
            continue
        r.update(quote(p,r))
        beds_left = max(0, int(r.get("beds_total", 0)) - int(r.get("beds_occupied", 0))-holds[r["id"]])
        if beds_left <= 0:
            continue  # hard constraint: only available beds
        if prefs.city and p.get("city", "").lower() != prefs.city.lower():
            continue
        if prefs.max_budget and float(r.get("rent_amount", 0)) > prefs.max_budget:
            continue  # hard constraint: budget
        if prefs.room_type and r.get("room_type") != prefs.room_type:
            continue  # hard constraint: room type

        reasoning: list[str] = []
        pref = 0.0
        rent = float(r.get("rent_amount", 0))
        if prefs.max_budget:
            util = rent / prefs.max_budget
            if util <= 0.7:
                pref += 30
                reasoning.append(f"Great value — ₹{rent:,.0f} uses just {int(util * 100)}% of your budget")
            elif util <= 0.85:
                pref += 20
                reasoning.append(f"Within your budget (₹{rent:,.0f} vs ₹{prefs.max_budget:,.0f} limit)")
            else:
                pref += 10
                reasoning.append(f"Fits your budget at ₹{rent:,.0f}/month")
        else:
            pref += 15
        if prefs.preferred_floor is not None:
            if r.get("floor") == prefs.preferred_floor:
                pref += 15
                reasoning.append(f"Floor {r.get('floor')} — exactly the floor you asked for")
            elif abs(int(r.get("floor", 0)) - prefs.preferred_floor) == 1:
                pref += 8
        if prefs.room_type:
            if r.get("room_type") == prefs.room_type:
                pref += 15
        else:
            pref += 8
        amen_need = [a for a in (prefs.amenities or []) if a]
        if amen_need:
            have = set(p.get("amenities", [])) | set(r.get("amenities", []))
            match = sum(1 for a in amen_need if a.lower() in {h.lower() for h in have})
            pref += (match / len(amen_need)) * 15
            if match == len(amen_need):
                reasoning.append("All your must-have amenities available (" + ", ".join(amen_need) + ")")
            elif match:
                reasoning.append(f"{match} of {len(amen_need)} preferred amenities available")
        else:
            pref += 8

        intel = 0.0
        rating = float(p.get("rating", 4.2))
        if rating >= 4.5:
            intel += 40
            reasoning.append(f"Highly rated property ({rating:.1f}★, {p.get('reviews_count', 0)} reviews)")
        elif rating >= 4.0:
            intel += 25
            reasoning.append(f"Well rated by residents ({rating:.1f}★)")
        else:
            intel += 10
        total_beds = int(r.get("beds_total", 1))
        occ_ratio = int(r.get("beds_occupied", 0)) / total_beds if total_beds else 0
        if beds_left <= 2 and occ_ratio >= 0.5:
            intel += 20
            reasoning.append(f"In high demand — only {beds_left} bed{'s' if beds_left != 1 else ''} left")
        else:
            intel += 8
        rate = complaints.get(p["id"], 0) / max(1, int(p.get("reviews_count", 0)) or 50)
        if rate < 0.05:
            intel += 20
        else:
            intel += 8

        total = pref * 0.6 + intel * 0.4
        match_pct = min(99, max(40, int(round(total))))
        if not reasoning:
            reasoning = ["Based on your preferences and availability"]
        results.append(Recommendation(
            property_id=p["id"], property_name=p.get("name", ""), property_city=p.get("city", ""),
            property_image=(p.get("images") or [""])[0], property_rating=rating,
            label=category(r),room_id=r["id"], room_number="", room_type=r.get("room_type", ""),
            floor=int(r.get("floor", 0)), rent_amount=rent, beds_left=beds_left,
            deposit_amount=r["deposit_amount"],quick=p.get("rules",{}).get("quick",False),match_percentage=match_pct,
            match_breakdown={"preference": int(round(pref)), "intelligence": int(round(intel))},
            reasoning=reasoning[:4],
        ))
    results.sort(key=lambda x: x.match_percentage, reverse=True)
    groups={}
    for result in results:
        key=(result.property_id,result.label)
        if key in groups:
            groups[key].beds_left+=result.beds_left
            groups[key].rent_amount=min(groups[key].rent_amount,result.rent_amount)
        else:groups[key]=result
    return list(groups.values())[:limit]


@router.get("/smart-match", response_model=list[Recommendation])
async def smart_match(
    city: str | None = None,
    max_budget: float | None = Query(default=None, gt=0),
    room_type: str | None = None,
    amenities: str | None = None,
    preferred_floor: int | None = None,
    limit: int = Query(default=6, le=12),
    member: dict = Depends(current_member),
):
    prefs = SmartPrefs(
        city=city, max_budget=max_budget, room_type=room_type,
        amenities=[a for a in (amenities or "").split(",") if a],
        preferred_floor=preferred_floor,
    )
    return await _score_rooms(prefs, limit=limit)


@router.get("/smart-match/property/{property_id}", response_model=list[Recommendation])
async def property_match(
    property_id: str,
    max_budget: float | None = Query(default=None, gt=0),
    room_type: str | None = None,
    amenities: str | None = None,
    preferred_floor: int | None = None,
    member: dict = Depends(current_member),
):
    prefs = SmartPrefs(
        max_budget=max_budget, room_type=room_type,
        amenities=[a for a in (amenities or "").split(",") if a],
        preferred_floor=preferred_floor,
    )
    return await _score_rooms(prefs, property_filter=property_id, limit=10)
