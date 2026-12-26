"""Booking threads are scoped to two participants and one hostel."""

from fastapi import APIRouter, Depends, HTTPException

from lib.authz import current_member, not_found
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
            created_at=now_iso(),
        ).model_dump()
        await db.conversations.insert_one(thread)
    return thread


async def append_message(thread, sender, text, event=False):
    async with db.atomic("thread:" + thread["id"]):
        msg = Message(
            conversation_id=thread["id"],
            sender_id=sender,
            sender_name=thread["participant_info"].get(sender, {}).get("name", "Member"),
            text=text,
            created_at=now_iso(),
        ).model_dump()
        msg["event"] = event
        await db.messages.insert_one(msg)
        await db.conversations.update_one(
            {"id": thread["id"]},
            {"$set": {"last_message": text, "last_at": msg["created_at"], "last_sender": sender}},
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


@router.get("/conversations")
async def inbox(member: dict = Depends(current_member)):
    uid = member["user_id"]
    rows = await db.conversations.find({"participants": uid}).sort("last_at", -1).to_list(None)
    out = []
    for row in rows:
        peer = next((x for x in row["participants"] if x != uid), None)
        info = row.get("participant_info", {}).get(peer, {})
        out.append(
            {
                **{k: row.get(k) for k in ("id", "property_id", "property_name", "last_at", "last_message")},
                "peer_id": peer,
                "peer_name": info.get("name") or "Member",
                "peer_role": info.get("role", ""),
            }
        )
    return out


async def require_participant(cid, uid):
    thread = await db.conversations.find_one({"id": cid, "participants": uid})
    if not thread:
        raise not_found()
    return thread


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
        msg = await append_message(thread, uid, text)
        for peer in thread["participants"]:
            if peer != uid:
                await notify(
                    peer,
                    "New message from " + msg["sender_name"],
                    thread["property_name"],
                    "/messages?c=" + cid,
                )
        return msg
