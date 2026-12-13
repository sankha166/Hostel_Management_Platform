"""Provision the administrator account from ADMIN_EMAIL using an interactive password prompt."""

import asyncio
import os
from getpass import getpass
from uuid import uuid4

from email_validator import EmailNotValidError, validate_email

from lib.authz import ENV
from lib.db import DuplicateKeyError, db
from lib.passwords import hash_password
from lib.util import now_iso


async def provision_admin() -> None:
    configured_email = os.environ.get("ADMIN_EMAIL", "").strip()
    if not configured_email:
        raise RuntimeError("Set ADMIN_EMAIL in the backend environment before provisioning")
    try:
        email = validate_email(configured_email, check_deliverability=False).normalized.lower()
    except EmailNotValidError as exc:
        raise RuntimeError("ADMIN_EMAIL is not a valid email address") from exc

    password = getpass("Set administrator password (minimum 12 characters): ")
    confirmation = getpass("Confirm administrator password: ")
    if password != confirmation:
        raise ValueError("Passwords do not match")
    password_hash = hash_password(password)
    user = await db.users.find_one({"email": email}, {"_id": 0})

    if user:
        user_id = user["user_id"]
        await db.promote_admin(user_id, password_hash)
    else:
        now = now_iso()
        user = {
            "user_id": str(uuid4()),
            "role": "admin",
            "env": ENV,
            "full_name": email.split("@", 1)[0],
            "email": email,
            "joined_at": now,
            "bootstrapped_at": now,
        }
        try:
            await db.create_auth_account(user, password_hash)
        except DuplicateKeyError as exc:
            raise RuntimeError("An account with ADMIN_EMAIL already exists; rerun to promote it") from exc
    print("Administrator account is provisioned.")


async def main() -> None:
    await db.open()
    try:
        await provision_admin()
    finally:
        await db.close()


if __name__ == "__main__":
    if os.name == "nt":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    asyncio.run(main())
