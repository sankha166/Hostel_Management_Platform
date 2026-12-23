"""Persistent verification queue. The configured issuer gateway must verify original evidence."""

import asyncio
import base64
import os
from datetime import datetime, timedelta, timezone
from typing import Literal

import httpx
from fastapi import HTTPException
from pydantic import AwareDatetime, BaseModel, Field, StrictBool

from lib.db import atomic, db
from lib.notify import notify
from lib.storage import get_object
from lib.util import now_iso
from models.nexus import new_id

CHECKS = {
    "owner": ["identity", "business", "document_integrity"],
    "property": ["address", "authority", "permits", "unique_premises", "document_integrity"],
}


def automatic():
    return os.getenv("VERIFICATION_MODE", "provider") != "manual"


def public_filter():
    return {"status": "active", **({"verified_until": {"$gt": now_iso()}} if automatic() else {})}


def eligible(p):
    return bool(
        p and p["status"] == "active" and (not automatic() or (p.get("verified_until") or "") > now_iso())
    )


class Verdict(BaseModel):
    case_id: str
    outcome: Literal["pass", "reject", "pending"]
    checks: dict[str, StrictBool]
    reference: str = Field(min_length=1, max_length=200)
    expires_at: AwareDatetime | None = None
    reason: str = Field(default="", max_length=300)


async def enqueue(kind, subject, owner):
    if not automatic():
        return
    now = now_iso()
    job = dict(
        id=new_id(),
        kind=kind,
        subject=subject,
        owner_id=owner,
        status="queued",
        attempts=0,
        due=now,
        created_at=now,
        policy="remote-v1",
        consent_at=now,
    )
    table, q = (db.owner_kyc, {"owner_id": owner}) if kind == "owner" else (db.properties, {"id": subject})
    await db.verifications.update_many(
        {"kind": kind, "subject": subject, "status": {"$in": ["queued", "running", "blocked"]}},
        {"$set": {"status": "superseded"}},
    )
    await table.update_one(q, {"$set": {"case_id": job["id"], "verified_until": None}})
    await db.verifications.insert_one(job)


async def source(job):
    if job["kind"] == "owner":
        return await db.owner_kyc.find_one(
            {"owner_id": job["owner_id"], "status": "pending", "case_id": job["id"]}
        )
    return await db.properties.find_one(
        {"id": job["subject"], "status": "pending_review", "case_id": job["id"]}
    )


@atomic
async def claim():
    job = await db.verifications.find_one(
        {"status": {"$in": ["queued", "running"]}, "due": {"$lte": now_iso()}}, sort=[("due", 1)]
    )
    if job:
        job.update(
            status="running",
            lease=new_id(),
            attempts=job["attempts"] + 1,
            due=(datetime.now(timezone.utc) + timedelta(minutes=8)).isoformat(),
        )
        await db.verifications.update_one({"id": job["id"]}, {"$set": job})
    return job


async def verify(job, doc):
    url, key = os.getenv("VERIFICATION_URL", ""), os.getenv("VERIFICATION_TOKEN", "")
    if not url.startswith("https://") or not key:
        raise ValueError("Gateway unavailable")
    owner = job["kind"] == "owner"
    fields = (
        ("personal", "address", "identity", "business")
        if owner
        else ("name", "type", "address", "city", "state", "district", "pincode", "owner_id")
    )
    payload = {k: doc.get(k) for k in fields}
    files = {}
    for field, fid in doc["docs"].items():
        if not fid:
            continue
        f = await db.files.find_one(
            {
                "id": fid,
                "uploader_id": job["owner_id"],
                "is_deleted": False,
                "purpose": "kyc_doc" if owner else "property_doc",
            }
        )
        if not f:
            raise ValueError("Invalid evidence")
        data, _ = await asyncio.to_thread(get_object, f["storage_path"])
        files[field] = {"type": f["content_type"], "base64": base64.b64encode(data).decode()}
    if not owner:
        profile = await db.owner_kyc.find_one({"owner_id": job["owner_id"], "status": "verified"})
        if not profile:
            raise ValueError("Owner unavailable")
        payload["operator_case"] = profile["case_id"]
    async with httpx.AsyncClient(timeout=35) as client:
        response = await client.post(
            url,
            headers={"Authorization": "Bearer " + key, "Idempotency-Key": job["id"]},
            json=dict(
                case_id=job["id"],
                kind=job["kind"],
                policy=job["policy"],
                fields=payload,
                required=CHECKS[job["kind"]],
                evidence=files,
            ),
        )
        response.raise_for_status()
        return Verdict.model_validate(response.json())


@atomic
async def finish(job, result):
    q = {"id": job["id"], "lease": job["lease"], "status": "running"}
    if not await db.verifications.find_one(q):
        return
    doc = await source(job)
    if not doc:
        await db.verifications.update_one(q, {"$set": {"status": "superseded"}})
        return
    owner = job["kind"] == "owner"
    now = now_iso()
    expiry = result.expires_at.astimezone(timezone.utc).isoformat() if result and result.expires_at else ""
    valid = result and result.case_id == job["id"]
    passed = (
        valid
        and result.outcome == "pass"
        and expiry > now
        and all(result.checks.get(k) is True for k in CHECKS[job["kind"]])
    )
    if passed and not owner:
        profile = await db.owner_kyc.find_one({"owner_id": job["owner_id"], "status": "verified"})
        expiry = min(expiry, (profile or {}).get("verified_until") or "")
        passed = expiry > now and bool(
            await db.rooms.count_documents({"property_id": doc["id"], "status": "active"})
        )
    if not passed and not (valid and result.outcome == "reject"):
        n = job["attempts"]
        due = datetime.now(timezone.utc) + timedelta(minutes=[1, 5, 30, 60][min(n - 1, 3)])
        await db.verifications.update_one(
            q, {"$set": {"status": "blocked" if n >= 4 else "queued", "due": due.isoformat()}}
        )
        if n == 4:
            await notify(
                job["owner_id"],
                "Verification delayed",
                "Your evidence is saved. No further upload is needed.",
                "/owner/reservations",
            )
        return
    reason = "" if passed else result.reason or "Please replace the evidence and submit again."
    update = dict(reviewed_at=now, verified_until=expiry if passed else None)
    if owner:
        status = "verified" if passed else "rejected"
        update.update(
            status=status, rejection_reason=reason, host_code="RN-" + job["id"][:8] if passed else ""
        )
        await db.owner_kyc.update_one({"owner_id": job["owner_id"]}, {"$set": update})
        await db.users.update_one({"user_id": job["owner_id"]}, {"$set": {"kyc_status": status}})
    else:
        update.update(status="active" if passed else "rejected", review_note=reason)
        await db.properties.update_one({"id": doc["id"]}, {"$set": update})
    await db.verifications.update_one(
        q,
        {
            "$set": {
                "status": "verified" if passed else "rejected",
                "reference": result.reference,
                "checks": result.checks,
                "reason": reason,
                "completed_at": now,
                "expires": update["verified_until"],
            }
        },
    )
    await notify(
        job["owner_id"],
        "Verification complete" if passed else "Evidence needs attention",
        reason or ("You can list a property." if owner else "Your listing is live."),
        "/owner/profile" if owner else "/owner/properties",
        "success" if passed else "warning",
    )


@atomic
async def renew():
    if not automatic():
        return
    for kind, table, status in [("owner", db.owner_kyc, "verified"), ("property", db.properties, "active")]:
        for doc in await table.find(
            {"status": status, "verified_until": {"$lte": now_iso(), "$gt": ""}}
        ).to_list(100):
            uid = doc["owner_id"]
            if kind == "owner":
                await table.update_one(
                    {"owner_id": uid},
                    {"$set": {"status": "rejected", "rejection_reason": "Renew expired evidence"}},
                )
                await db.users.update_one({"user_id": uid}, {"$set": {"kyc_status": "rejected"}})
            else:
                await table.update_one(
                    {"id": doc["id"]},
                    {"$set": {"status": "rejected", "review_note": "Renew expired evidence"}},
                )
            await notify(
                uid,
                "Verification expired",
                "Update your evidence to resume bookings.",
                "/owner/profile" if kind == "owner" else "/owner/properties",
                "warning",
            )


def guard_manual():
    if automatic():
        raise HTTPException(409, "Provider checks are required. Retry a blocked case in Operations.")
