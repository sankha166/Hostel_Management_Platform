"""Email/password registration and opaque, revocable cookie sessions."""

import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Literal
from uuid import uuid4

from email_validator import EmailNotValidError, validate_email
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from lib.authz import ENV, SESSION_COOKIE_NAME
from lib.db import DuplicateKeyError, db
from lib.passwords import hash_password, verify_password
from lib.util import now_iso
from models.nexus import MeResponse, Profile

router = APIRouter(prefix="/auth", tags=["auth"])
SESSION_TTL_DAYS = max(1, int(os.environ.get("SESSION_TTL_DAYS", "14")))
COOKIE_SECURE = os.environ.get(
    "COOKIE_SECURE", "true" if os.environ.get("APP_ENV") == "production" else "false"
).lower() == "true"
COOKIE_SAMESITE = os.environ.get("COOKIE_SAMESITE", "lax").lower()
if COOKIE_SAMESITE not in {"lax", "strict", "none"}:
    raise RuntimeError("COOKIE_SAMESITE must be lax, strict, or none")
if COOKIE_SAMESITE == "none" and not COOKIE_SECURE:
    raise RuntimeError("COOKIE_SECURE must be true when COOKIE_SAMESITE=none")


class RegisterIn(BaseModel):
    email: str
    password: str = Field(min_length=12, max_length=72)
    full_name: str = Field(min_length=1, max_length=120)
    role: Literal["student", "owner"] = "student"


class LoginIn(BaseModel):
    email: str
    password: str = Field(min_length=1, max_length=72)


def _email(value: str) -> str:
    try:
        return validate_email(value, check_deliverability=False).normalized.lower()
    except EmailNotValidError as exc:
        raise HTTPException(status_code=422, detail="Enter a valid email address") from exc


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _set_session(response: Response, token: str) -> None:
    response.set_cookie(
        SESSION_COOKIE_NAME,
        token,
        max_age=SESSION_TTL_DAYS * 24 * 60 * 60,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite=COOKIE_SAMESITE,
        path="/",
    )


async def _start_session(response: Response, user_id: str) -> None:
    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(days=SESSION_TTL_DAYS)
    await db.create_session(_token_hash(token), user_id, expires_at)
    _set_session(response, token)


def _auth_response(user: dict) -> MeResponse:
    return MeResponse(bootstrapped=True, profile=Profile.model_validate(user))


@router.post("/register", response_model=MeResponse, status_code=201)
async def register(body: RegisterIn, response: Response):
    email = _email(body.email)
    admin_email = os.environ.get("ADMIN_EMAIL", "").strip().lower()
    if admin_email and hmac.compare_digest(email, admin_email):
        raise HTTPException(
            status_code=403,
            detail="This address is reserved for the provisioned administrator account",
        )
    existing = await db.users.find_one({"email": email}, {"_id": 0, "user_id": 1})
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    full_name = body.full_name.strip()
    if not full_name:
        raise HTTPException(status_code=422, detail="Full name cannot be blank")
    try:
        password_hash = await run_in_threadpool(hash_password, body.password)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    now = now_iso()
    user = {
        "user_id": str(uuid4()),
        "role": body.role,
        "env": ENV,
        "full_name": full_name,
        "email": email,
        "joined_at": now,
        "bootstrapped_at": now,
    }
    try:
        await db.create_auth_account(user, password_hash)
    except DuplicateKeyError as exc:
        raise HTTPException(status_code=409, detail="An account with this email already exists") from exc
    await _start_session(response, user["user_id"])
    return _auth_response(user)


@router.post("/login", response_model=MeResponse)
async def login(body: LoginIn, request: Request, response: Response):
    email = _email(body.email)
    attempt_key = hashlib.sha256(email.encode("utf-8")).hexdigest()
    if not await db.login_allowed(attempt_key):
        raise HTTPException(status_code=429, detail="Too many sign-in attempts; try again later")
    user = await db.users.find_one({"email": email}, {"_id": 0})
    password_hash = await db.password_hash(user["user_id"]) if user else None
    valid = await run_in_threadpool(verify_password, body.password, password_hash)
    if not valid:
        raise HTTPException(status_code=401, detail="Email or password is incorrect")
    await db.clear_login_failures(attempt_key)
    await _start_session(response, user["user_id"])
    return _auth_response(user)


@router.post("/logout", status_code=204)
async def logout(request: Request, response: Response):
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if token:
        await db.delete_session(_token_hash(token))
    response.delete_cookie(
        SESSION_COOKIE_NAME,
        path="/",
        httponly=True,
        secure=COOKIE_SECURE,
        samesite=COOKIE_SAMESITE,
    )
