"""An owner's reusable handwritten mark. Each approval keeps its own copy."""
from base64 import b64decode, b64encode
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, SecretStr
from starlette.concurrency import run_in_threadpool

from lib.authz import owner_member
from lib.db import db
from lib.passwords import verify_password
from lib.payment_docs import render_signature
from lib.util import now_iso
from models.nexus import new_id

router = APIRouter()
PATH = "/owner/payment-signature"


async def confirm_password(user_id: str, password: SecretStr) -> None:
    key = "payment-signature:" + user_id
    if not await db.login_allowed(key, limit=5):
        raise HTTPException(429, "Too many attempts. Try again in 15 minutes.")
    value = password.get_secret_value()
    if not value or len(value.encode("utf-8")) > 72 or not await run_in_threadpool(
        verify_password, value, await db.password_hash(user_id)
    ):
        raise HTTPException(403, "Check your account password")
    await db.clear_login_failures(key)


class SignatureChange(BaseModel):
    action: Literal["save", "remove"]
    password: SecretStr
    version: str = Field(default="", max_length=64)
    strokes: list[list[tuple[int, int]]] = Field(default_factory=list, max_length=100)


@router.get(PATH)
async def signature_settings(response: Response, member: dict = Depends(owner_member)):
    response.headers["Cache-Control"] = "private, no-store"
    saved = await db.owner_payment_signatures.find_one({"id": member["user_id"]})
    if not saved:
        return {"version": ""}
    return {key: saved[key] for key in ("version", "updated_at", "png")}


@router.post(PATH)
async def change_signature(body: SignatureChange, member: dict = Depends(owner_member)):
    uid = member["user_id"]
    await confirm_password(uid, body.password)
    async with db.atomic("payment-signature:" + uid):
        current = await db.owner_payment_signatures.find_one({"id": uid})
        if body.version != (current or {}).get("version", ""):
            raise HTTPException(409, "Your signature changed. Reopen settings.")
        if body.action == "remove":
            await db.owner_payment_signatures.delete_one({"id": uid})
        else:
            png, _ = render_signature(body.strokes)
            # Only this private collection holds the reusable mark, never the public profile.
            await db.owner_payment_signatures.update_one(
                {"id": uid},
                {"$set": {"version": new_id(), "updated_at": now_iso(),
                          "png": b64encode(png).decode("ascii")}},
                upsert=True,
            )
    return {"ok": True}


async def approval_mark(uid: str, version: str) -> tuple[bytes, str]:
    """Run under the caller's payment transaction, after password confirmation."""
    async with db.atomic("payment-signature:" + uid):
        saved = await db.owner_payment_signatures.find_one({"id": uid, "version": version})
        if not saved:
            raise HTTPException(409, "Your saved signature changed. Reopen this payment.")
        return b64decode(saved["png"], validate=True), "image/png"
