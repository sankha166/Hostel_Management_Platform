"""Platform reporting and paged work queues. Only explicit display fields leave the API."""

import asyncio
from collections import Counter, defaultdict
from datetime import date

from fastapi import HTTPException

from lib.authz import effective_role
from lib.db import db
from lib.util import last_n_month_labels, month_label, today_iso

# Collection, ordering field and public-to-admin projection. Never select a table
# or document field from a request parameter.
SECTIONS = {
    "users": (
        "users",
        "joined_at",
        "user_id full_name email phone role joined_at avatar_url",
    ),
    "bookings": (
        "bookings",
        "created_at",
        "id student_name student_email property_name room_number room_type_pref move_in_date message created_at status",
    ),
    "payments": (
        "payments",
        "due_date",
        "id student_name property_name type description amount due_date paid_date status method transaction_id rent_month",
    ),
    "complaints": (
        "complaints",
        "created_at",
        "id student_name property_name title description category priority status created_at sla_deadline resolution_notes photo_ids",
    ),
    "properties": (
        "properties",
        "created_at",
        "id name type city state district pincode address owner_name owner_id rating status created_at submitted_at review_note contact_phone lat lng images docs",
    ),
    "verifications": (
        "owner_kyc",
        "submitted_at",
        "owner_id host_code status submitted_at",
    ),
}

STATUS = """CASE
    WHEN collection='users' THEN CASE WHEN document->>'role' IN ('admin','owner')
        THEN document->>'role' ELSE 'student' END
    WHEN collection='payments' AND document->>'status'='pending'
        AND nullif(left(document->>'due_date',10),'') < %(today)s
        THEN 'overdue'
    ELSE coalesce(document->>'status','unknown') END"""


def project(section, doc, status):
    row = {key: doc[key] for key in SECTIONS[section][2].split() if key in doc}
    if section == "users":
        row["role"] = effective_role(doc.get("role"))
    else:
        row["status"] = status
    if section == "verifications":
        source = doc.get("review_snapshot") or doc
        person = source.get("personal") or {}
        row.update(
            full_name=person.get("full_name"),
            email=person.get("email"),
            brand_name=(source.get("business") or {}).get("brand_name"),
        )
    return row


async def records(section, q, status, page, size, oldest):
    if section not in SECTIONS:
        raise HTTPException(404, "Unknown admin section")
    collection, stamp, fields = SECTIONS[section]
    search = [
        "document->>'" + f + "'"
        for f in fields.split()
        if f
        not in {
            "docs",
            "images",
            "avatar_url",
            "photo_ids",
            "lat",
            "lng",
            "status",
            "role",
        }
    ]
    condition = ""
    if section == "verifications":
        condition = "AND document->>'status' IN ('pending','verified','rejected')"
        search += [
            "coalesce(nullif(document->'review_snapshot','null'::jsonb), document)#>>'{"
            + path
            + "}'"
            for path in ("personal,full_name", "personal,email", "business,brand_name")
        ]
    direction = "ASC" if oldest else "DESC"
    # Count all matching groups and read just one page in the same snapshot.
    statement = f"""
        WITH hits AS (
          SELECT record_key, {STATUS} AS state, document->>'{stamp}' AS stamp
          FROM rn_documents WHERE collection=%(collection)s {condition}
            AND (%(term)s = '' OR strpos(lower(concat_ws(' ', {','.join(search)})),lower(%(term)s)) > 0)
        ), totals AS (
          SELECT state,count(*) AS n FROM hits GROUP BY state
        ), selected AS (
          SELECT * FROM hits WHERE %(filter)s='all' OR state=%(filter)s
          ORDER BY stamp {direction} NULLS LAST, record_key LIMIT %(size)s OFFSET %(offset)s
        )
        SELECT counts, s.state, d.document
        FROM (SELECT jsonb_object_agg(state,n) AS counts FROM totals) t
        LEFT JOIN selected s ON TRUE
        LEFT JOIN rn_documents d ON d.collection=%(collection)s AND d.record_key=s.record_key
        ORDER BY s.stamp {direction} NULLS LAST,s.record_key
    """
    async with db.connection() as conn:
        rows = await (
            await conn.execute(
                statement,
                {
                    "today": today_iso(),
                    "collection": collection,
                    "term": q.strip(),
                    "filter": status,
                    "size": size,
                    "offset": (page - 1) * size,
                },
            )
        ).fetchall()
    counts = rows[0][0] or {}
    return {
        "counts": counts,
        "total": sum(counts.values()) if status == "all" else counts.get(status, 0),
        "items": [
            project(section, doc, state) for _, state, doc in rows if doc is not None
        ],
    }


async def stats():
    async with db.connection() as conn:
        rows = await (
            await conn.execute(
                f"""
            SELECT collection, {STATUS},
                CASE WHEN collection='payments' AND document->>'status'='paid' THEN left(document->>'paid_date',7) END,
                count(*),
                sum(CASE WHEN collection='payments' AND document->>'status'='paid' THEN nullif(document->>'amount','')::numeric ELSE 0 END),
                sum(CASE WHEN collection='rooms' THEN nullif(document->>'beds_total','')::int ELSE 0 END),
                sum(CASE WHEN collection='rooms' THEN nullif(document->>'beds_occupied','')::int ELSE 0 END)
            FROM rn_documents WHERE collection IN ('users','rooms','bookings','properties','payments','complaints','owner_kyc')
            GROUP BY 1,2,3""",
                {"today": today_iso()},
            )
        ).fetchall()

    groups = defaultdict(Counter)
    series = dict.fromkeys(last_n_month_labels(12), 0)
    beds = occupied = collected = 0
    for collection, state, month, n, amount, capacity, used in rows:
        groups[collection][state] += n
        beds += capacity or 0
        occupied += used or 0
        collected += amount or 0
        if month:
            try:
                label = month_label(date.fromisoformat(month + "-01"))
            except ValueError:
                continue
            if label in series:
                series[label] += amount or 0

    async def recent(section, fields):
        return (
            await db[section]
            .find({}, {f: 1 for f in fields.split()})
            .sort(SECTIONS[section][1], -1)
            .to_list(6)
        )

    bookings, complaints, users = await asyncio.gather(
        recent("bookings", "id student_name property_name created_at status"),
        recent("complaints", "id title property_name created_at status"),
        recent("users", "user_id full_name avatar_url email role joined_at"),
    )
    for user in users:
        user["role"] = effective_role(user.get("role"))
    u, p, b, c, m = (
        groups[key]
        for key in ("users", "properties", "bookings", "complaints", "payments")
    )
    return {
        "users_total": u.total(),
        "users_by_role": {r: u[r] for r in ("admin", "student", "owner")},
        "properties_total": p.total(),
        "properties_active": p["active"],
        "properties_pending": p["pending_review"],
        "kyc_pending": groups["owner_kyc"]["pending"],
        "rooms_total": groups["rooms"].total(),
        "beds_total": beds,
        "beds_occupied": occupied,
        "occupancy": round(100 * occupied / beds) if beds else 0,
        "revenue_series": [
            {"month": label, "revenue": round(value, 2)}
            for label, value in series.items()
        ],
        "collected_total": round(collected, 2),
        "pending_payments": m["pending"] + m["overdue"],
        "overdue_payments": m["overdue"],
        "bookings": {
            "total": b.total(),
            "new": b["new"],
            "approved": b["approved"],
            "rejected": b["rejected"],
        },
        "complaints": {
            "open_only": c["open"],
            "total": c.total(),
            "open": c["open"] + c["in_progress"],
            "resolved": c["resolved"] + c["closed"],
        },
        "recent_bookings": bookings,
        "recent_complaints": complaints,
        "recent_users": users,
    }
