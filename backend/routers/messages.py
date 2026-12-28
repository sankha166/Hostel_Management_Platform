"""Booking threads are scoped to two participants and one hostel."""

from fastapi import APIRouter, Depends, HTTPException

from lib.authz import current_member, not_found, require_role
from lib.db import db
from lib.notify import notify
from lib.util import now_iso
from models.nexus import Conversation, Message, MessageIn

router = APIRouter()


async def conversation(b, owner_name=None):
    ids = [b["student_id"], b["owner_id"]]
    thread = await db.conversations.find_one({"participants": {"$all": ids}, "property_id": b["property_id"]})
    if not thread:
        if not owner_name:
            owner = await db.users.find_one({"user_id": ids[1]}, {"full_name": 1})
            owner_name = (owner or {}).get("full_name")
        thread = Conversation(
            participants=ids,
            property_id=b["property_id"],
            property_name=b["property_name"],
            participant_info={
                ids[0]: {"name": b.get("student_name") or "Student", "role": "student"},
                ids[1]: {"name": owner_name or "Owner", "role": "owner"},
            },
            last_at=now_iso(),
            created_at=now_iso(),
        ).model_dump()
        await db.conversations.insert_one(thread)
    return thread


async def append_message(thread, sender, text, event=False, name=None):
    async with db.atomic("thread:" + thread["id"]):
        msg = Message(
            conversation_id=thread["id"],
            sender_id=sender,
            sender_name=name or (thread.get("participant_info") or {}).get(sender, {}).get("name", "Member"),
            text=text,
            created_at=now_iso(),
        ).model_dump()
        msg["event"] = event
        await db.messages.insert_one(msg)
        await db.conversations.update_one(
            {"id": thread["id"]},
            {
                "$set": {
                    "last_message": text,
                    "last_at": msg["created_at"],
                    "last_sender": sender,
                    "last_id": msg["id"],
                }
            },
        )
        return msg


async def booking_event(b, text, student=False):
    """Call within the property transaction. Preserve the original message and every decision."""
    thread = await conversation(b)
    sender = b["student_id" if student else "owner_id"]
    await append_message(thread, sender, text, True)
    if not b.get("conversation_id"):
        await db.bookings.update_one({"id": b["id"]}, {"$set": {"conversation_id": thread["id"]}})
    return thread["id"]


@router.post("/student/properties/{pid}/conversation")
async def contact_owner(pid: str, member: dict = Depends(require_role("student"))):
    """Resolve the recipient from the listing or the student's active stay, never the request body."""
    async with db.atomic(pid):
        prop = await db.properties.find_one({"id": pid})
        stay = await db.stays.find_one(
            {
                "property_id": pid,
                "student_id": member["user_id"],
                "status": {"$in": ["active", "notice_given"]},
            }
        )
        if not stay and (not prop or prop.get("status") != "active" or prop.get("listed") is False):
            raise not_found()
        owner_id = stay["owner_id"] if stay else prop["owner_id"]
        if not await db.users.find_one({"user_id": owner_id}):
            raise HTTPException(409, "The hostel owner is unavailable")
        thread = await conversation(
            {
                "property_id": pid,
                "property_name": (prop or {}).get("name") or (stay or {}).get("property_name", ""),
                "student_id": member["user_id"],
                "student_name": member.get("full_name"),
                "owner_id": owner_id,
            }
        )
        if stay and thread["id"] != stay.get("conversation_id"):
            await db.stays.update_one({"id": stay["id"]}, {"$set": {"conversation_id": thread["id"]}})
        return {"id": thread["id"]}


def unread(row, uid):
    return bool(
        row.get("last_id")
        and row.get("last_sender") != uid
        and (row.get("seen") or {}).get(uid) != row["last_id"]
    )


@router.get("/conversations")
async def inbox(member: dict = Depends(current_member)):
    uid = member["user_id"]
    rows = await db.conversations.find({"participants": uid}).sort("last_at", -1).to_list(None)
    peers = {pid for row in rows for pid in row["participants"] if pid != uid}
    properties = {row["property_id"] for row in rows if row.get("property_id")}
    people = (
        {
            x["user_id"]: x
            for x in await db.users.find(
                {"user_id": {"$in": list(peers)}}, {"user_id": 1, "full_name": 1, "role": 1, "avatar_url": 1}
            ).to_list(None)
        }
        if peers
        else {}
    )
    places = (
        {
            x["id"]: x
            for x in await db.properties.find(
                {"id": {"$in": list(properties)}}, {"name": 1, "city": 1, "images": 1}
            ).to_list(None)
        }
        if properties
        else {}
    )
    out = []
    for row in rows:
        peer = next((x for x in row["participants"] if x != uid), None)
        if not peer or len(row["participants"]) != 2:
            continue
        info = (row.get("participant_info") or {}).get(peer, {})
        contact = people.get(peer, {})
        place = places.get(row.get("property_id"), {})
        role = (
            contact.get("role") or info.get("role") or ("owner" if member["role"] == "student" else "student")
        )
        out.append(
            {
                **{k: row.get(k) for k in ("id", "property_id", "last_at", "last_message", "last_id")},
                "property_name": place.get("name") or row.get("property_name") or "",
                "city": place.get("city", ""),
                "thumbnail": (place.get("images") or [""])[0],
                "peer_id": peer,
                "peer_name": (contact.get("full_name") or "").strip() or info.get("name") or role.title(),
                "peer_role": role,
                "peer_avatar_url": contact.get("avatar_url", ""),
                "available": bool(contact),
                "unread": unread(row, uid),
                "sent_by_me": row.get("last_sender") == uid,
            }
        )
    return out


async def require_participant(cid, uid):
    thread = await db.conversations.find_one({"id": cid, "participants": uid})
    if not thread or len(thread["participants"]) != 2 or len(set(thread["participants"])) != 2:
        raise not_found()
    return thread


@router.post("/conversations/{cid}/read/{mid}")
async def mark_read(cid: str, mid: str, member: dict = Depends(current_member)):
    uid = member["user_id"]
    async with db.atomic("thread:" + cid):
        thread = await require_participant(cid, uid)
        if thread.get("last_id") == mid and unread(thread, uid):
            seen = {**(thread.get("seen") or {}), uid: mid}
            await db.conversations.update_one({"id": cid}, {"$set": {"seen": seen}})
    return {"ok": True}


@router.get("/conversations/{cid}/messages")
async def history(cid: str, member: dict = Depends(current_member)):
    await require_participant(cid, member["user_id"])
    return await db.messages.find({"conversation_id": cid}).sort("created_at", 1).to_list(None)


@router.post("/conversations/{cid}/messages")
async def reply(cid: str, body: MessageIn, member: dict = Depends(current_member)):
    text = body.text.strip()
    if not text:
        raise HTTPException(422, "Enter a message")
    uid = member["user_id"]
    async with db.atomic("thread:" + cid):
        thread = await require_participant(cid, uid)
        peer = next(x for x in thread["participants"] if x != uid)
        if not await db.users.find_one({"user_id": peer}):
            raise HTTPException(409, "This contact is no longer available")
        msg = await append_message(thread, uid, text, name=member.get("full_name"))
        await notify(
            peer,
            "New message from " + msg["sender_name"],
            thread.get("property_name") or "Messages",
            "/messages?c=" + cid,
        )
        return msg
