"""Private conversations created by booking requests and reservations."""

from fastapi import APIRouter, Depends, HTTPException

from lib.authz import current_member, not_found
from lib.db import db, atomic
from lib.util import now_iso
from models.nexus import Message, MessageIn

router = APIRouter()


@router.get("/conversations")
async def threads(member: dict = Depends(current_member)):
    uid = member["user_id"]
    rows = await db.conversations.find({"participants": {"$all": [uid]}}).sort("last_at", -1).to_list(200)
    result = []
    for row in rows:
        peer = next((x for x in row["participants"] if x != uid), "")
        info = row.get("participant_info", {}).get(peer, {})
        result.append(
            dict(
                id=row["id"],
                peer_id=peer,
                peer_name=info.get("name") or "Member",
                peer_role=info.get("role", ""),
                property_id=row.get("property_id"),
                property_name=row.get("property_name", ""),
                last_message=row.get("last_message", ""),
                last_at=row.get("last_at"),
            )
        )
    return result


async def participant(cid, uid):
    if not await db.conversations.find_one({"id": cid, "participants": {"$all": [uid]}}):
        raise not_found()


@router.get("/conversations/{cid}/messages")
async def history(cid: str, member: dict = Depends(current_member)):
    await participant(cid, member["user_id"])
    rows = await db.messages.find({"conversation_id": cid}).sort("created_at", -1).to_list(500)
    return rows[::-1]


@router.post("/conversations/{cid}/messages")
@atomic
async def send(cid: str, body: MessageIn, member: dict = Depends(current_member)):
    await participant(cid, member["user_id"])
    if not body.text.strip():
        raise HTTPException(422, "Enter a message")
    msg = Message(
        conversation_id=cid,
        sender_id=member["user_id"],
        sender_name=member.get("full_name") or "Member",
        text=body.text.strip(),
        created_at=now_iso(),
    )
    await db.messages.insert_one(msg.model_dump())
    await db.conversations.update_one(
        {"id": cid}, {"$set": {"last_message": msg.text, "last_at": msg.created_at}}
    )
    return msg
