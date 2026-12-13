"""Shared Mongo handle — import `client`/`db` from here (server.py, routers, seed.py)."""

import logging
import os
from pathlib import Path

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, IndexModel

load_dotenv(Path(__file__).parent.parent / ".env")

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

logger = logging.getLogger(__name__)

UID = IndexModel([("id", ASCENDING)], name="id_unique", unique=True)

# One entry per collection: every field a route filters, sorts, or dedupes on. Applied by ensure_indexes() at startup.
INDEXES: dict[str, list[IndexModel]] = {
    "status_checks": [IndexModel([("timestamp", DESCENDING)], name="timestamp_desc")],
    "users": [
        IndexModel([("user_id", ASCENDING)], name="user_id_unique", unique=True),
        IndexModel([("role", ASCENDING)], name="role"),
        IndexModel([("env", ASCENDING)], name="env"),
    ],
    "properties": [
        UID,
        IndexModel([("owner_id", ASCENDING)], name="owner"),
        IndexModel([("city", ASCENDING), ("status", ASCENDING)], name="city_status"),
        IndexModel([("status", ASCENDING), ("rating", DESCENDING)], name="status_rating"),
    ],
    "rooms": [
        UID,
        IndexModel([("property_id", ASCENDING)], name="property"),
        IndexModel([("property_id", ASCENDING), ("room_type", ASCENDING), ("rent_amount", ASCENDING)], name="property_type_rent"),
    ],
    "bookings": [
        UID,
        IndexModel([("owner_id", ASCENDING), ("created_at", DESCENDING)], name="owner_created"),
        IndexModel([("student_id", ASCENDING), ("created_at", DESCENDING)], name="student_created"),
        IndexModel([("property_id", ASCENDING)], name="property"),
    ],
    "stays": [
        UID,
        IndexModel([("student_id", ASCENDING), ("status", ASCENDING)], name="student_status"),
        IndexModel([("owner_id", ASCENDING), ("status", ASCENDING)], name="owner_status"),
        IndexModel([("property_id", ASCENDING)], name="property"),
    ],
    "payments": [
        UID,
        IndexModel([("student_id", ASCENDING), ("due_date", ASCENDING)], name="student_due"),
        IndexModel([("owner_id", ASCENDING), ("created_at", DESCENDING)], name="owner_created"),
        IndexModel([("status", ASCENDING), ("due_date", ASCENDING)], name="status_due"),
        IndexModel([("property_id", ASCENDING), ("status", ASCENDING)], name="property_status"),
    ],
    "complaints": [
        UID,
        IndexModel([("student_id", ASCENDING), ("created_at", DESCENDING)], name="student_created"),
        IndexModel([("owner_id", ASCENDING), ("created_at", DESCENDING)], name="owner_created"),
        IndexModel([("status", ASCENDING)], name="status"),
    ],
    "wallet_txns": [
        UID,
        IndexModel([("student_id", ASCENDING), ("created_at", DESCENDING)], name="student_created"),
    ],
    "conversations": [
        UID,
        IndexModel([("participants", ASCENDING), ("last_at", DESCENDING)], name="participants_last"),
    ],
    "messages": [
        UID,
        IndexModel([("conversation_id", ASCENDING), ("created_at", ASCENDING)], name="conversation_created"),
    ],
    "wishlist": [
        UID,
        IndexModel([("student_id", ASCENDING), ("property_id", ASCENDING)], name="student_property", unique=True),
    ],
    "food_cooks": [UID],
    "food_dishes": [
        UID,
        IndexModel([("cook_id", ASCENDING)], name="cook"),
        IndexModel([("category", ASCENDING)], name="category"),
    ],
    "food_orders": [
        UID,
        IndexModel([("student_id", ASCENDING), ("created_at", DESCENDING)], name="student_created"),
    ],
    "payment_transactions": [
        IndexModel([("session_id", ASCENDING)], name="session_id_unique", unique=True),
    ],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:  # one at a time so a bad spec skips only itself
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:  # never block boot on an index; the log line names what to fix
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)
