"""Roles & principal — the app's single authorization module.

Role list is CODE (ships on every publish); each person's role is DATA on their
`users` doc keyed by the stable Clerk user id. Records are scoped by ownership:
owners see their own properties' data, students their own, admins everything.
"""

import os

import requests
from fastapi import Depends, HTTPException
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from clerk_auth import require_user
from lib.db import db
from lib.util import now_iso

# Highest first; keep `admin` first.
ROLES = ["admin", "owner", "student"]
DEFAULT_ROLE = "student"
RETIRED_ROLES: dict[str, str] = {}
RANK = {r: len(ROLES) - i for i, r in enumerate(ROLES)}

# Which Clerk instance signed the person in: the first publish copies preview users into Live's database.
ENV = "live" if os.environ.get("CLERK_PUBLISHABLE_KEY", "").startswith("pk_live_") else "preview"
IN_ENV = {"env": {"$in": [ENV, None]}}


def effective_role(role) -> str:
    role = RETIRED_ROLES.get(role, role)
    return role if role in ROLES else DEFAULT_ROLE


def _is_admin_email(user_id: str) -> bool:  # one Clerk lookup on first sign-in, never per request
    admins = {e.strip().lower() for e in os.environ.get("ADMIN_EMAIL", "").split(",") if e.strip()}
    if not admins:
        return False
    r = requests.get(
        f"https://api.clerk.com/v1/users/{user_id}",
        timeout=10,
        headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "emergent-app"},
    )
    r.raise_for_status()
    return any(
        e["email_address"].lower() in admins and (e.get("verification") or {}).get("status") == "verified"
        for e in r.json().get("email_addresses", [])
    )


async def current_member(user: dict = Depends(require_user)) -> dict:
    """The signed-in app profile with role, created on first sign-in."""
    uid = user["user_id"]
    member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if member is None or not member.get("role"):
        role = "admin" if _is_admin_email(uid) else DEFAULT_ROLE
        await db.users.update_one(
            {"user_id": uid, "role": {"$in": [None, ""]}},
            {"$set": {"role": role}},
            upsert=True,
        )
        try:
            member = await db.users.find_one_and_update(
                {"user_id": uid},
                {"$setOnInsert": {"user_id": uid, "role": role, "joined_at": now_iso()}},
                upsert=True,
                projection={"_id": 0},
                return_document=ReturnDocument.AFTER,
            )
        except DuplicateKeyError:
            member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if member.get("env") != ENV:
        await db.users.update_one({"user_id": uid}, {"$set": {"env": ENV}})
    return {**member, "env": ENV, "role": effective_role(member.get("role"))}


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
