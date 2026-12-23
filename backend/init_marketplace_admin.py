"""Provision a fresh administrator interactively without exposing credentials in arguments."""

import asyncio
import os
from getpass import getpass

from email_validator import validate_email
from lib.db import db
from lib.passwords import hash_password
from lib.util import now_iso
from models.nexus import new_id


async def main():
    address = validate_email(os.environ["ADMIN_EMAIL"], check_deliverability=False).normalized.lower()
    password = getpass("New administrator password: ")
    if password != getpass("Repeat password: "):
        raise SystemExit("Passwords do not match")
    await db.open()
    try:
        if await db.users.find_one({"email": address}):
            raise SystemExit("Account exists. No credentials or permissions changed.")
        await db.create_auth_account(
            dict(
                user_id=new_id(),
                email=address,
                role="admin",
                full_name="Platform admin",
                joined_at=now_iso(),
                bootstrapped_at=now_iso(),
            ),
            hash_password(password),
        )
    finally:
        await db.close()


if __name__ == "__main__":
    asyncio.run(main())
