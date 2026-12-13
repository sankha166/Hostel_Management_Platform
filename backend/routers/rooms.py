"""Rooms: owner CRUD + status rules (no deletion with occupied beds)."""

from fastapi import APIRouter, Depends, HTTPException

from lib.authz import current_member, not_found, owner_member
from lib.db import db
from lib.util import now_iso
from models.nexus import Room, RoomIn
from routers.properties import _own_property

router = APIRouter()


@router.get("/owner/properties/{property_id}/rooms")
async def list_rooms(property_id: str, member: dict = Depends(owner_member)):
    await _own_property(member, property_id)
    rooms = await db.rooms.find({"property_id": property_id}, {"_id": 0}).sort(
        [("floor", 1), ("room_number", 1)]).to_list(500)
    for r in rooms:
        r["beds_left"] = max(0, r.get("beds_total", 0) - r.get("beds_occupied", 0))
    return rooms


@router.post("/owner/properties/{property_id}/rooms", response_model=Room)
async def create_room(property_id: str, body: RoomIn, member: dict = Depends(owner_member)):
    await _own_property(member, property_id)
    dup = await db.rooms.find_one({"property_id": property_id, "room_number": body.room_number})
    if dup:
        raise HTTPException(status_code=409, detail=f"Room {body.room_number} already exists")
    beds = {"single": 1, "double": 2, "triple": 3}.get(body.room_type, body.beds_total)
    room = Room(**{**body.model_dump(), "beds_total": beds}, property_id=property_id, created_at=now_iso())
    await db.rooms.insert_one(room.model_dump())
    return room


async def _own_room(member: dict, room_id: str) -> dict:
    room = await db.rooms.find_one({"id": room_id}, {"_id": 0})
    if not room:
        raise not_found()
    await _own_property(member, room["property_id"])
    return room


@router.patch("/owner/rooms/{room_id}", response_model=Room)
async def update_room(room_id: str, body: RoomIn, member: dict = Depends(owner_member)):
    room = await _own_room(member, room_id)
    if body.room_number != room["room_number"]:
        dup = await db.rooms.find_one(
            {"property_id": room["property_id"], "room_number": body.room_number, "id": {"$ne": room_id}})
        if dup:
            raise HTTPException(status_code=409, detail=f"Room {body.room_number} already exists")
    beds = {"single": 1, "double": 2, "triple": 3}.get(body.room_type, body.beds_total)
    if body.beds_total and body.beds_total != beds:
        beds = max(beds, int(room.get("beds_occupied", 0)))
    changes = body.model_dump() | {"beds_total": beds}
    if int(room.get("beds_occupied", 0)) > beds:
        raise HTTPException(status_code=409, detail="Room has more occupants than the new bed count")
    await db.rooms.update_one({"id": room_id}, {"$set": changes})
    doc = await db.rooms.find_one({"id": room_id}, {"_id": 0})
    return Room(**doc)


@router.delete("/owner/rooms/{room_id}")
async def delete_room(room_id: str, member: dict = Depends(owner_member)):
    room = await _own_room(member, room_id)
    if int(room.get("beds_occupied", 0)) > 0:
        raise HTTPException(status_code=409, detail="Room has occupants — check them out first")
    await db.rooms.delete_one({"id": room_id})
    return {"ok": True}
