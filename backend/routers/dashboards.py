"""Aggregated dashboards: owner analytics + student my-stay overview."""

from datetime import date

from fastapi import APIRouter, Depends

from lib.authz import current_member, owner_member
from lib.db import db
from lib.inventory import quote
from lib.util import add_months, days_until, last_n_month_labels, month_label, next_due_date, today_iso
from models.nexus import Payment

router = APIRouter()


@router.get("/owner/dashboard")
async def owner_dashboard(member: dict = Depends(owner_member)):
    q = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    props = await db.properties.find(q, {"_id": 0}).to_list(200)
    by_id={p["id"]:p for p in props}
    prop_ids=list(by_id)
    rooms = await db.rooms.find({"property_id": {"$in": prop_ids}}, {"_id": 0}).to_list(2000) if prop_ids else []

    for r in rooms:r.update(quote(by_id[r["property_id"]],r))
    beds_total = sum(int(r.get("beds_total", 0)) for r in rooms)
    beds_occupied = sum(int(r.get("beds_occupied", 0)) for r in rooms)
    occupancy = round(beds_occupied / beds_total * 100) if beds_total else 0

    stays = await db.stays.find({**q, "status": "active"}, {"_id": 0}).to_list(500)
    expected_monthly = sum(float(s.get("rent_amount", 0)) for s in stays)

    # revenue: payments paid within each of the last 6 months
    labels = last_n_month_labels(6)
    revenue_series = []
    now = today_iso()
    for lb in labels:
        revenue_series.append({"month": lb, "revenue": 0.0})
    pays = await db.payments.find({**q, "status": "paid"}, {"_id": 0, "paid_date": 1, "amount": 1}).to_list(5000)
    month_index = {lb: i for i, lb in enumerate(labels)}
    for p in pays:
        pd = p.get("paid_date") or ""
        try:
            d = date.fromisoformat(pd[:10])
            lb = month_label(d)
            if lb in month_index:
                revenue_series[month_index[lb]]["revenue"] += float(p.get("amount", 0))
        except (ValueError, TypeError):
            continue
    collected_this_month = revenue_series[-1]["revenue"]
    # current-month revenue for the headline card = paid this month + still-expected
    pending_now = await db.payments.find(
        {**q, "status": {"$in": ["pending", "overdue"]}, "type": "rent"}, {"_id": 0, "amount": 1}).to_list(500)
    outstanding = sum(float(x.get("amount", 0)) for x in pending_now)

    new_bookings = await db.bookings.find(
        {**q, "status": "new"}, {"_id": 0}).sort("created_at", -1).to_list(10)
    recent_payments = await db.payments.find(
        {**q, "status": "paid"}, {"_id": 0}).sort("paid_date", -1).to_list(8)

    from lib.inventory import attach_students
    await attach_students(new_bookings,True)
    await attach_students(recent_payments)
    for entry in recent_payments:entry.pop("template",None)
    room_types: dict[str, dict] = {}
    for r in rooms:
        rt = r.get("room_type", "double")
        agg = room_types.setdefault(rt, {"type": rt, "count": 0, "rent_sum": 0.0, "beds": 0, "occupied": 0})
        agg["count"] += 1
        agg["rent_sum"] += float(r.get("rent_amount", 0))
        agg["beds"] += int(r.get("beds_total", 0))
        agg["occupied"] += int(r.get("beds_occupied", 0))
    room_overview = [
        {"type": rt, "count": a["count"],
         "avg_rent": round(a["rent_sum"] / a["count"]) if a["count"] else 0,
         "occupancy": round(a["occupied"] / a["beds"] * 100) if a["beds"] else 0}
        for rt, a in sorted(room_types.items())
    ]

    # ---- overview extras (owner dashboard mockup) ----
    all_paid_total = sum(float(p.get("amount", 0)) for p in pays)
    due_docs = await db.payments.find({**q, "status": {"$in": ["pending", "overdue"]}},
                                      {"_id": 0, "amount": 1, "status": 1}).to_list(5000)
    due_total = sum(float(x.get("amount", 0)) for x in due_docs)
    overdue_total = sum(float(x.get("amount", 0)) for x in due_docs if x.get("status") == "overdue")
    prev = revenue_series[-2]["revenue"] if len(revenue_series) > 1 else 0
    growth = round((collected_this_month - prev) / prev * 100, 1) if prev else 0.0
    rooms_occupied = sum(1 for r in rooms if int(r.get("beds_occupied", 0)) > 0)
    by_prop: dict[str, dict] = {}
    for r in rooms:
        a = by_prop.setdefault(r["property_id"], {"beds": 0, "occ": 0, "rooms": 0, "min": None})
        a["beds"] += int(r.get("beds_total", 0)); a["occ"] += int(r.get("beds_occupied", 0)); a["rooms"] += 1
        rent = float(r.get("rent_amount") or 0)
        a["min"] = rent if a["min"] is None else min(a["min"], rent)
    tenants_by_prop: dict[str, int] = {}
    for st in stays:
        tenants_by_prop[st.get("property_id", "")] = tenants_by_prop.get(st.get("property_id", ""), 0) + 1
    property_summary = []
    for p in props:
        a = by_prop.get(p["id"], {"beds": 0, "occ": 0, "rooms": 0, "min": None})
        property_summary.append({
            "id": p["id"], "name": p.get("name", ""), "city": p.get("city", ""), "state": p.get("state", ""),
            "image": (p.get("images") or [""])[0], "status": p.get("status", "active"),
            "rooms_count": a["rooms"], "beds_total": a["beds"], "beds_occupied": a["occ"],
            "occupancy": round(a["occ"] / a["beds"] * 100) if a["beds"] else 0,
            "price_from": a["min"] or p.get("base_price", 0) or 0, "tenants": tenants_by_prop.get(p["id"], 0)})

    activity: list[dict] = []
    for b in await db.bookings.find(q, {"_id": 0}).sort("created_at", -1).to_list(6):
        activity.append({"kind": "booking", "student_id": b.get("student_id"), "property_id": b.get("property_id"), "stay_id": b.get("stay_id"), "title": b.get("student_name", ""), "subtitle": b.get("property_name", ""),
                         "detail": "Booking request", "status": b.get("status", ""), "at": b.get("created_at") or ""})
    for c in await db.complaints.find(q, {"_id": 0}).sort("created_at", -1).to_list(6):
        activity.append({"kind": "complaint", "student_id": c.get("student_id"), "property_id": c.get("property_id"), "stay_id": c.get("stay_id"), "title": c.get("student_name", ""), "subtitle": c.get("property_name", ""),
                         "detail": c.get("title", "Maintenance"), "status": c.get("status", ""), "at": c.get("created_at") or ""})
    for x in recent_payments[:6]:
        activity.append({"kind": "payment", "student_id": x.get("student_id"), "property_id": x.get("property_id"), "stay_id": x.get("stay_id"), "title": x.get("student_name", ""), "subtitle": x.get("property_name", ""),
                         "detail": (f"Room {x['room_number']} " if x.get("room_number") else "") + (x.get("description") or "Rent"),
                         "status": "paid", "at": x.get("paid_date") or ""})
    for st in await db.stays.find(q, {"_id": 0}).sort("created_at", -1).to_list(4):
        activity.append({"kind": "checkin", "student_id": st.get("student_id"), "property_id": st.get("property_id"), "stay_id": st.get("id"), "title": st.get("student_name", ""), "subtitle": st.get("property_name", ""),
                         "detail": f"Checked in · Room {st.get('room_number', '')}", "status": st.get("status", ""),
                         "at": st.get("created_at") or st.get("check_in") or ""})
    # balance the feed: newest few of each kind, then newest-first overall
    by_kind: dict[str, list] = {}
    for a in sorted(activity, key=lambda a: a["at"], reverse=True):
        by_kind.setdefault(a["kind"], []).append(a)
    activity = [a for items in by_kind.values() for a in items[:3]]
    activity.sort(key=lambda a: a["at"][:10], reverse=True)

    return {
        "total_tenants": len(stays),
        "properties_active": sum(1 for p in props if p.get("status") == "active" and p.get("listed",True)),
        "properties_pending": sum(1 for p in props if p.get("status") == "pending_review"),
        "rooms_occupied": rooms_occupied,
        "total_revenue": round(all_paid_total, 2),
        "due_revenue": round(due_total, 2),
        "overdue_revenue": round(overdue_total, 2),
        "revenue_growth": growth,
        "pending_requests": await db.bookings.count_documents({**q, "status": "new"}),
        "property_summary": property_summary,
        "recent_activity": activity[:10],
        "total_properties": len(props),
        "total_rooms": len(rooms),
        "beds_total": beds_total,
        "beds_occupied": beds_occupied,
        "occupancy": occupancy,
        "monthly_revenue": round(collected_this_month, 2),
        "expected_monthly": round(expected_monthly, 2),
        "outstanding": round(outstanding, 2),
        "revenue_series": revenue_series,
        "recent_requests": new_bookings,
        "recent_payments": recent_payments,
        "room_overview": room_overview,
        "open_complaints": await db.complaints.count_documents({**q, "status": {"$in": ["open", "in_progress"]}}),
    }


@router.get("/student/dashboard")
async def student_dashboard(member: dict = Depends(current_member)):
    q = {} if member["role"] == "admin" else {"student_id": member["user_id"]}
    stay = await db.stays.find_one({**q, "status": {"$in": ["active", "notice_given"]}},
                                   {"_id": 0}, sort=[("created_at", -1)])
    if not stay:
        return {"stay": None, "next_due": None, "pending_bills": [], "recent_payments": [],
                "wallet_balance": 0.0, "unread_messages": 0}
    p = await db.properties.find_one({"id": stay.get("property_id")}, {"_id": 0})
    if p:
        p["house_rules"]=p.get("rules",{}).get("house_rules",[]);p.pop("docs",None);p.pop("rules",None)
    owner = await db.users.find_one({"user_id": stay.get("owner_id")}, {"_id": 0})

    await db.payments.update_many(
        {"student_id": stay["student_id"], "status": "pending", "review_pending":{"$ne":True},"due_date": {"$lt": today_iso()}},
        {"$set": {"status": "overdue"}})
    pending = await db.payments.find(
        {"student_id": stay["student_id"], "status": {"$in": ["pending", "overdue"]}},
        {"_id": 0}).sort("due_date", 1).to_list(100)
    rent_due = next((x for x in pending if x["type"] == "rent"), None)
    bills = [x for x in pending if x["type"] != "rent"]
    paid = await db.payments.find({"student_id": stay["student_id"], "status": "paid"},
                                  {"_id": 0}).sort("paid_date", -1).to_list(6)
    for entry in paid:entry.pop("template",None)
    txns = await db.wallet_txns.find({"student_id": stay["student_id"]}, {"_id": 0}).to_list(500)
    balance = round(sum(t["amount"] if t["type"] == "credit" else -t["amount"] for t in txns), 2)
    convos = await db.conversations.find({"participants": member["user_id"]}, {"_id": 0}).to_list(50)

    next_due = None
    if rent_due:
        next_due = {
            "id": rent_due["id"], "amount": rent_due["amount"], "due_date": rent_due["due_date"],
            "days_remaining": max(0, days_until(rent_due["due_date"])),
            "review_note":rent_due.get("review_note",""),"review_pending":bool(rent_due.get("review_pending")),"cash_request":bool(rent_due.get("cash_request")), "rent_month": rent_due.get("rent_month", ""), "status": rent_due["status"],
        }
    return {
        "stay": {**stay, "property": p,
                 "owner": {"name": (owner or {}).get("full_name", "Property Owner"),
                           "phone": (owner or {}).get("phone", ""), "email": (owner or {}).get("email", "")}},
        "next_due": next_due,
        "pending_bills": bills,
        "recent_payments": paid,
        "wallet_balance": balance,
        "unread_messages": len(convos),
        "due_anchor": next_due_date(),
    }
