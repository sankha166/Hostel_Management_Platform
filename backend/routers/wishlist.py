"""Wishlist: toggle + saved properties."""

from fastapi import APIRouter, Depends

from lib.authz import current_member, not_found
from lib.db import db
from lib.util import now_iso
from models.nexus import WishItem, new_id
from routers.properties import card_view,attach_price_from

router = APIRouter()


@router.get("/wishlist")
async def my_wishlist(member: dict = Depends(current_member)):
    q = {} if member["role"] == "admin" else {"student_id": member["user_id"]}
    items = await db.wishlist.find(q, {"_id": 0}).sort("created_at", -1).to_list(100)
    out = []
    for it in items:
        p = await db.properties.find_one({"id": it["property_id"], "status": "active","listed":{"$ne":False}}, {"_id": 0})
        if p:
            out.append(p)
    return [card_view(p) for p in await attach_price_from(out)]


@router.post("/wishlist/{property_id}")
async def toggle_wishlist(property_id: str, member: dict = Depends(current_member)):
    p = await db.properties.find_one({"id": property_id,"status":"active","listed":{"$ne":False}}, {"_id": 0})
    if not p:
        raise not_found()
    existing = await db.wishlist.find_one({"student_id": member["user_id"], "property_id": property_id})
    if existing:
        await db.wishlist.delete_one({"id": existing["id"]})
        return {"wished": False}
    item = WishItem(id=new_id(), student_id=member["user_id"], property_id=property_id, created_at=now_iso())
    await db.wishlist.insert_one(item.model_dump())
    return {"wished": True}


@router.get("/wishlist/ids")
async def my_wishlist_ids(member: dict = Depends(current_member)):
    items = await db.wishlist.find({"student_id": member["user_id"]}, {"_id": 0, "property_id": 1}).to_list(100)
    return [i["property_id"] for i in items]
