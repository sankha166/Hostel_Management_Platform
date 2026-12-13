"""Authenticated principals and ownership scopes."""

import hashlib
import os

from fastapi import Depends, HTTPException, Request

from lib.db import db

ROLES = ["admin", "owner", "student"]
DEFAULT_ROLE = "student"
RETIRED_ROLES: dict[str, str] = {}
RANK = {r: len(ROLES) - i for i, r in enumerate(ROLES)}

ENV = os.environ.get("APP_ENV", "production")
IN_ENV: dict = {}
SESSION_COOKIE_NAME = "rn_session"


async def require_user(request: Request) -> dict:
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="Sign in required")
    session_hash = hashlib.sha256(token.encode()).hexdigest()
    user_id = await db.session_user(session_hash)
    if not user_id:
        raise HTTPException(status_code=401, detail="Session expired; sign in again")
    return {"user_id": user_id}


def effective_role(role) -> str:
    role = RETIRED_ROLES.get(role, role)
    return role if role in ROLES else DEFAULT_ROLE


async def current_member(user: dict = Depends(require_user)) -> dict:
    """Load the authenticated user's current profile and role."""
    uid = user["user_id"]
    member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if member is None:
        raise HTTPException(status_code=401, detail="Account no longer exists")
    return {**member, "role": effective_role(member.get("role"))}


def require_role(*roles: str):
    async def check(member: dict = Depends(current_member)) -> dict:
        if member["role"] not in roles:
            raise HTTPException(status_code=403, detail="Not allowed")
        return member
    return check


def require_admin():
    return require_role("admin")


# ---- ownership scopes -------------------------------------------------------

async def owner_scope(member: dict) -> dict:
    """Query filter for everything an owner may see. Admins see the platform."""
    if member["role"] == "admin":
        return {}
    return {"owner_id": member["user_id"]}


async def student_scope(member: dict) -> dict:
    if member["role"] == "admin":
        return {}
    return {"student_id": member["user_id"]}


def not_found() -> HTTPException:
    # "not yours" answers 404, same as "not found" — never leak existence.
    return HTTPException(status_code=404, detail="Not found")


# Owner-portal routes: owners act on their own scope, admins on the platform.
owner_member = require_role("owner", "admin")
