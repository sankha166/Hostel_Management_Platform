"""Seed adoption: seeded demo data ships owner_id/student_id = __seed__ sentinels.
The FIRST owner (resp. student) that signs up adopts the seeded dataset so the
dashboards look like the product mockups from day one. Later signups start clean.
"""

import logging

from lib.db import db

log = logging.getLogger(__name__)

SEED_OWNER = "__seed_owner__"
SEED_STUDENT = "__seed_student__"


async def claim_seed_data(role: str, user_id: str, display_name: str) -> bool:
    claimed = False
    try:
        if role == "owner":
            owned = await db.properties.count_documents({"owner_id": user_id})
            if owned == 0:
                res = await db.properties.update_many({"owner_id": SEED_OWNER}, {"$set": {"owner_id": user_id}})
                if res.modified_count:
                    claimed = True
                    for coll in ("stays", "payments", "complaints", "bookings"):
                        await db[coll].update_many({"owner_id": SEED_OWNER}, {"$set": {"owner_id": user_id}})
                    await _relabel_conversations(SEED_OWNER, user_id, display_name, "owner")
                    await mark_demo_owner_verified(user_id, display_name)
        elif role == "student":
            mine = await db.stays.count_documents({"student_id": user_id})
            if mine == 0:
                res = await db.stays.update_many({"student_id": SEED_STUDENT}, {"$set": {"student_id": user_id, "student_name": display_name}})
                if res.modified_count:
                    claimed = True
                    for coll in ("payments", "complaints", "wallet_txns", "wishlist", "food_orders", "bookings"):
                        await db[coll].update_many(
                            {"student_id": SEED_STUDENT},
                            {"$set": {"student_id": user_id, **({"student_name": display_name} if coll in ("payments", "complaints", "bookings") else {})}},
                        )
                    await _relabel_conversations(SEED_STUDENT, user_id, display_name, "student")
    except Exception:
        log.exception("seed claim failed for %s", user_id)
    return claimed


async def _relabel_conversations(seed_id: str, user_id: str, display_name: str, role: str) -> None:
    convos = await db.conversations.find({"participants": seed_id}).to_list(200)
    for c in convos:
        participants = [user_id if p == seed_id else p for p in c.get("participants", [])]
        info = dict(c.get("participant_info") or {})
        info.pop(seed_id, None)
        info[user_id] = {"name": display_name, "role": role}
        await db.conversations.update_one(
            {"id": c["id"]},
            {"$set": {"participants": participants, "participant_info": info}},
        )
        await db.messages.update_many(
            {"conversation_id": c["id"], "sender_id": seed_id},
            {"$set": {"sender_id": user_id, "sender_name": display_name}},
        )


async def mark_demo_owner_verified(user_id: str, display_name: str) -> None:
    """The demo owner adopts verified hostels, so they start as a Verified Host."""
    from lib.util import now_iso
    from models.nexus import Kyc
    u = await db.users.find_one({"user_id": user_id}, {"_id": 0}) or {}
    k = Kyc(owner_id=user_id, status="verified", host_code="RN-HOST-88421", submitted_at=now_iso(), reviewed_at=now_iso(),
            personal={"full_name": display_name, "email": u.get("email", ""), "phone": u.get("phone", "") or "+91 98765 43210"},
            address={"line1": "Plot No. 12, Block EP & GP, Sector V, Salt Lake", "state": "West Bengal",
                     "district": "North 24 Parganas", "city": "Kolkata", "pincode": "700091"},
            business={"legal_name": "Green Valley Student Living Private Limited", "brand_name": "Green Valley Hostels",
                      "gstin": "19AACCG4820K1Z2", "trade_license": "LIC/2024/SALT-LAKE/88421", "operating_since": "2021-04",
                      "description": "Student-focused accommodation, co-living and home-cooked meals across Kolkata."},
            identity={"id_type": "aadhaar", "id_number": "XXXX XXXX 4821", "pan_number": "ABCPK1234F"})
    await db.owner_kyc.update_one({"owner_id": user_id}, {"$setOnInsert": k.model_dump()}, upsert=True)
    await db.users.update_one({"user_id": user_id}, {"$set": {"kyc_status": "verified"}})
