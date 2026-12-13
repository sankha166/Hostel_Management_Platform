"""Idempotent seed — realistic demo data matching the Residential Nexus mockups.

Run: cd /app/backend && python seed.py
Only touches seed-flagged docs ({seed: true}); real users' data is never touched.
Seeded records carry owner_id/student_id sentinels (__seed_owner__ / __seed_student__)
and remain synthetic demo records, separate from registered accounts.
"""

import asyncio

from lib.db import db, ensure_indexes
from lib.util import add_months, month_label, next_due_date, now_iso, today as _today, today_iso

SEED_OWNER = "__seed_owner__"
SEED_STUDENT = "__seed_student__"

today = _today()  # date object — add_months/replace work on dates, never strings

IMG = {
    "hero_building": "https://images.unsplash.com/photo-1580216643062-cf460548a66a?auto=format&fit=crop&w=1200&q=80",
    "building2": "https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=1200&q=80",
    "building3": "https://images.unsplash.com/photo-1586381084141-6ab5237379bd?auto=format&fit=crop&w=1200&q=80",
    "building4": "https://images.unsplash.com/photo-1432297984334-707d34c4163a?auto=format&fit=crop&w=1200&q=80",
    "room1": "https://images.unsplash.com/photo-1743867840110-ee532b7c6fb9?auto=format&fit=crop&w=1200&q=80",
    "room2": "https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1200&q=80",
    "room3": "https://images.unsplash.com/photo-1709805619372-40de3f158e83?auto=format&fit=crop&w=1200&q=80",
    "room4": "https://images.unsplash.com/photo-1555930112-0159bcdc3fe5?auto=format&fit=crop&w=1200&q=80",
    "campus": "https://images.unsplash.com/photo-1792897515899-a0662aa13c05?auto=format&fit=crop&w=1200&q=80",
    "chef1": "https://images.unsplash.com/photo-1625631980777-823fc2938950?auto=format&fit=crop&w=800&q=80",
    "chef2": "https://images.unsplash.com/photo-1625631980683-825234bfb7d5?auto=format&fit=crop&w=800&q=80",
    "chef3": "https://images.unsplash.com/photo-1752920802442-f309a4670a5f?auto=format&fit=crop&w=800&q=80",
    "food1": "https://images.unsplash.com/photo-1589778655375-3e622a9fc91c?auto=format&fit=crop&w=800&q=80",
    "food2": "https://images.unsplash.com/photo-1559561724-732dbca7be1e?auto=format&fit=crop&w=800&q=80",
    "food3": "https://images.unsplash.com/photo-1588644525273-f37b60d78512?auto=format&fit=crop&w=800&q=80",
    "food4": "https://images.unsplash.com/photo-1743674453123-93356ade2891?auto=format&fit=crop&w=800&q=80",
    "m_man1": "https://images.unsplash.com/photo-1625241152315-4a698f74ceb7?auto=format&fit=crop&w=400&q=80",
    "m_man2": "https://images.unsplash.com/photo-1757744705465-ea08b0ddc38a?auto=format&fit=crop&w=400&q=80",
    "m_man3": "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80",
    "m_woman1": "https://images.unsplash.com/photo-1725033489648-a819750348eb?auto=format&fit=crop&w=400&q=80",
    "m_woman2": "https://images.unsplash.com/photo-1463335361701-e90f4c5045d0?auto=format&fit=crop&w=400&q=80",
    "m_woman3": "https://images.unsplash.com/photo-1533128361669-69c065857a13?auto=format&fit=crop&w=400&q=80",
}

OWNER_AVATAR = IMG["m_man3"]

SEED_COLLECTIONS = [
    "roommate_profiles",
    "properties", "rooms", "stays", "payments", "complaints", "wallet_txns",
    "conversations", "messages", "wishlist", "food_cooks", "food_dishes",
    "food_orders", "bookings",
]


async def clean_seed() -> None:
    """Narrowly filtered: only removes previously seeded docs, never user data."""
    for coll in SEED_COLLECTIONS:
        await db[coll].delete_many({"seed": True})


def nid(prefix: str) -> str:
    import uuid
    return f"{prefix}-{str(uuid.uuid4())[:8]}"


async def seed_properties() -> list[dict]:
    props = [
        dict(name="Green Valley Hostel", type="hostel", city="Kolkata",
             address="24A, Salt Lake Sector V, Near College More", rating=4.5, reviews_count=128,
             amenities=["WiFi", "AC", "Food", "Laundry", "Power Backup", "CCTV"],
             images=[IMG["hero_building"], IMG["room1"], IMG["room2"]],
             description="A calm, green campus-style hostel minutes from Salt Lake's college belt. Fully furnished 1/2/3-sharing rooms, home-style meals three times a day, and 24x7 security.",
             base_price=2800),
        dict(name="Cozy PG Near College", type="pg", city="Kolkata",
             address="12/B, Hindustan Park, Gariahat", rating=4.5, reviews_count=120,
             amenities=["WiFi", "AC", "Food", "Housekeeping"],
             images=[IMG["room4"], IMG["room1"]],
             description="Warm family-run PG two minutes from the main college gate. Home-cooked Bengali meals, study desks in every room and a reading lounge.",
             base_price=5000),
        dict(name="Modern Hostel with Gym", type="hostel", city="Bangalore",
             address="80 Feet Road, Koramangala 4th Block", rating=4.8, reviews_count=189,
             amenities=["Gym", "WiFi", "AC", "Laundry", "Cafe"],
             images=[IMG["building2"], IMG["room3"]],
             description="Purpose-built student hostel with an in-house gym, cafe and co-working lounge. Walking distance to major coaching centres and startup offices.",
             base_price=6000),
        dict(name="Premium Shared Accommodation", type="coliving", city="Delhi",
             address="Sector 12, Dwarka, Near Metro Station", rating=4.6, reviews_count=75,
             amenities=["WiFi", "AC", "Food", "Housekeeping", "Gym"],
             images=[IMG["building3"], IMG["room1"]],
             description="Premium coliving with en-suite rooms, community kitchen and weekend events. Metro connectivity right at the doorstep.",
             base_price=7000),
        dict(name="Sunrise Residency", type="pg", city="Pune",
             address="Lane 6, Koregaon Park", rating=4.4, reviews_count=64,
             amenities=["WiFi", "Food", "Power Backup"],
             images=[IMG["building4"], IMG["room4"]],
             description="Bright and airy PG in Koregaon Park with sunrise-facing study nooks and unlimited filter coffee.",
             base_price=5500),
        dict(name="Scholar's Den", type="hostel", city="Kota",
             address="Road No. 1, Talwandi", rating=4.7, reviews_count=210,
             amenities=["WiFi", "AC", "Food", "Library", "CCTV"],
             images=[IMG["room3"], IMG["campus"]],
             description="Built for JEE/NEET aspirants — silent study floors, doubt-solving rooms and a reference library open till midnight.",
             base_price=4200),
        dict(name="Techies Nest", type="coliving", city="Hyderabad",
             address="Madhapur, HITEC City", rating=4.6, reviews_count=98,
             amenities=["WiFi", "AC", "Gym", "Housekeeping", "Cafe"],
             images=[IMG["building2"], IMG["room2"]],
             description="Coliving for working professionals and interns in HITEC City — high-speed fibre, phone booths and a rooftop lounge.",
             base_price=6500),
        dict(name="Sea Breeze Girls Hostel", type="hostel", city="Mumbai",
             address="Bandra West, Near Carter Road", rating=4.7, reviews_count=143,
             amenities=["WiFi", "AC", "Food", "CCTV", "Laundry"],
             images=[IMG["hero_building"], IMG["room1"]],
             description="Safe, sea-facing girls-only hostel with biometric entry, warden on every floor and evening walks on the promenade.",
             base_price=7500, gender_policy="female"),
    ]
    docs = []
    for i, p in enumerate(props):
        doc = {
            "id": nid("prop"), "owner_id": SEED_OWNER, "owner_name": "Rajesh Kumar",
            "meals_available": True, "gender_policy": p.pop("gender_policy", "any"),
            "status": "active", "seed": True, "created_at": now_iso(), **p,
        }
        if i == 0:
            doc["id"] = "prop-green-valley"  # stable id so stays/rooms line up
        docs.append(doc)
    await db.properties.insert_many(docs)
    return docs


ROOMS_GV = [
    # (room_number, type, floor, rent, total, occupied)
    ("101", "single", 1, 4500, 1, 1), ("102", "double", 1, 3500, 2, 2),
    ("103", "double", 1, 3500, 2, 2), ("104", "triple", 1, 2800, 3, 3),
    ("105", "double", 1, 3500, 2, 2), ("201", "single", 2, 4600, 1, 1),
    ("202", "double", 2, 3400, 2, 2), ("203", "triple", 2, 2800, 3, 3),
    ("204", "double", 2, 5500, 2, 1), ("205", "single", 2, 4500, 1, 1),
    ("301", "single", 3, 4700, 1, 1), ("302", "triple", 3, 2900, 3, 2),
    ("303", "double", 3, 3600, 2, 2), ("304", "triple", 3, 2800, 3, 3),
    ("305", "double", 3, 3500, 2, 0),
]


async def seed_rooms(props: list[dict]) -> list[dict]:
    docs = []
    for num, rtype, floor, rent, total, occ in ROOMS_GV:
        docs.append({"id": nid("room"), "property_id": "prop-green-valley", "room_number": num,
                     "room_type": rtype, "floor": floor, "beds_total": total, "beds_occupied": occ,
                     "rent_amount": rent, "amenities": ["AC", "WiFi"] if rent >= 3500 else ["WiFi"],
                     "status": "active", "seed": True, "created_at": now_iso()})
    fills = {"single": (1, 1), "double": (2, 1), "triple": (3, 2)}
    for p in props[1:]:
        for n in range(1, 5):
            rtype = ("single", "double", "double", "triple")[n - 1]
            total, occ = fills[rtype]
            if n == 4:
                occ = total  # keep others mostly full
            docs.append({"id": nid("room"), "property_id": p["id"], "room_number": f"{n}0{n}",
                         "room_type": rtype, "floor": 1 if n <= 2 else 2,
                         "beds_total": total, "beds_occupied": occ,
                         "rent_amount": p["base_price"] + (n - 1) * 150,
                         "amenities": ["WiFi"], "status": "active", "seed": True, "created_at": now_iso()})
    await db.rooms.insert_many(docs)
    return docs


TENANTS = [
    # (name, avatar, room_number, email, phone) — demo student occupies Room 204
    ("Aditi Sharma", IMG["m_woman2"], "304"),
    ("Rohan Das", IMG["m_man1"], "102"),
    ("Priya Singh", IMG["m_woman1"], "205"),
    ("Vikram Patel", IMG["m_man2"], "101"),
    ("Sneha Roy", IMG["m_woman3"], "202"),
    ("Arjun Mehta", IMG["m_man1"], "203"),
    ("Kavya Iyer", IMG["m_woman2"], "301"),
    ("Rahul Verma", IMG["m_man2"], "303"),
    ("Ishita Bose", IMG["m_woman1"], "104"),
]


async def seed_stays_and_payments(rooms: list[dict]) -> list[dict]:
    gv_rooms = {r["room_number"]: r for r in rooms if r["property_id"] == "prop-green-valley"}
    stays = []
    # demo student's stay — Room 204
    r204 = gv_rooms["204"]
    stays.append({
        "id": "stay-demo", "seed": True, "student_id": SEED_STUDENT, "student_name": "Aarav Sen",
        "owner_id": SEED_OWNER, "property_id": "prop-green-valley", "property_name": "Green Valley Hostel",
        "room_id": r204["id"], "room_number": "204", "room_type": "double", "floor": 2,
        "rent_amount": r204["rent_amount"], "deposit_amount": r204["rent_amount"],
        "check_in": add_months(today, -6).replace(day=1).isoformat(),
        "expected_check_out": add_months(today, 6).isoformat(),
        "agreement_signed": add_months(today, -6).replace(day=1).isoformat(),
        "status": "active", "created_at": now_iso(),
    })
    for i, (name, avatar, room_no) in enumerate(TENANTS):
        r = gv_rooms[room_no]
        stays.append({
            "id": nid("stay"), "seed": True, "student_id": f"__tenant_{i}__", "student_name": name,
            "owner_id": SEED_OWNER, "property_id": "prop-green-valley", "property_name": "Green Valley Hostel",
            "room_id": r["id"], "room_number": room_no, "room_type": r["room_type"], "floor": r["floor"],
            "rent_amount": r["rent_amount"], "deposit_amount": r["rent_amount"],
            "check_in": add_months(today, -4 - (i % 3)).isoformat(),
            "expected_check_out": None, "agreement_signed": add_months(today, -4 - (i % 3)).isoformat(),
            "status": "active", "created_at": now_iso(),
        })
    await db.stays.insert_many(stays)

    # rent payments: 6 months of history; current month pending for 2 tenants + demo student
    payments = []
    for s in stays:
        rent = float(s["rent_amount"])
        for back in range(5, 0, -1):
            d = add_months(today, -back).replace(day=25)
            payments.append(_paid_rent(s, rent, d))
        d = add_months(today, 0).replace(day=25)
        if s["student_id"] in (SEED_STUDENT, "__tenant_2__"):  # demo + Priya still owe this month
            payments.append({
                "id": nid("pay"), "seed": True, "student_id": s["student_id"], "student_name": s["student_name"],
                "owner_id": SEED_OWNER, "property_id": s["property_id"], "property_name": s["property_name"],
                "stay_id": s["id"], "type": "rent", "description": f"Rent - {month_label(d)}",
                "amount": rent, "due_date": next_due_date(), "paid_date": None,
                "status": "pending", "method": None, "transaction_id": None,
                "rent_month": month_label(), "created_at": now_iso(),
            })
        else:
            payments.append(_paid_rent(s, rent, d))
    # utility bills for the demo student
    from datetime import timedelta
    t = today_iso()[:10]
    import datetime as _dt
    plus = lambda n: ( _dt.date.fromisoformat(t) + _dt.timedelta(days=n)).isoformat()
    bills = [
        ("electricity", "Electricity Bill", 420, plus(2), "pending"),
        ("water", "Water Bill", 180, plus(5), "pending"),
        ("maintenance", "Maintenance", 300, plus(9), "pending"),
        ("electricity", "Electricity Bill", 385, add_months(today, -1).replace(day=20).isoformat(), "paid"),
        ("water", "Water Bill", 180, add_months(today, -1).replace(day=20).isoformat(), "paid"),
        ("maintenance", "Maintenance", 300, add_months(today, -1).replace(day=20).isoformat(), "paid"),
    ]
    for btype, desc, amount, due, status in bills:
        payments.append({
            "id": nid("pay"), "seed": True, "student_id": SEED_STUDENT, "student_name": "Aarav Sen",
            "owner_id": SEED_OWNER, "property_id": "prop-green-valley", "property_name": "Green Valley Hostel",
            "stay_id": "stay-demo", "type": btype, "description": desc, "amount": amount,
            "due_date": due, "paid_date": today_iso() if status == "paid" else None,
            "status": status, "method": "cash" if status == "paid" else None, "transaction_id": None,
            "rent_month": "", "created_at": now_iso(),
        })
    await db.payments.insert_many(payments)
    return stays


def _paid_rent(s: dict, rent: float, d) -> dict:
    return {
        "id": nid("pay"), "seed": True, "student_id": s["student_id"], "student_name": s["student_name"],
        "owner_id": SEED_OWNER, "property_id": s["property_id"], "property_name": s["property_name"],
        "stay_id": s["id"], "type": "rent", "description": f"Rent - {month_label(d)}",
        "amount": rent, "due_date": d.isoformat(), "paid_date": d.isoformat(),
        "status": "paid", "method": "cash", "transaction_id": None,
        "rent_month": month_label(d), "created_at": now_iso(),
    }


async def seed_complaints_and_wallet() -> None:
    import datetime as _dt
    complaints = [
        {"id": "cmp-demo-1", "seed": True, "property_id": "prop-green-valley", "property_name": "Green Valley Hostel",
         "owner_id": SEED_OWNER, "student_id": SEED_STUDENT, "student_name": "Aarav Sen",
         "category": "wifi", "title": "WiFi router not working in Room 204",
         "description": "The router in the 2nd floor corridor keeps dropping. Speed is under 1 Mbps after 8pm.",
         "priority": "medium", "status": "resolved", "sla_hours": 48,
         "sla_deadline": now_iso(), "sla_breached": False,
         "resolution_notes": "Router replaced with a new dual-band unit; speed tested at 80 Mbps.",
         "created_at": now_iso(), "updated_at": now_iso()},
        {"id": "cmp-demo-2", "seed": True, "property_id": "prop-green-valley", "property_name": "Green Valley Hostel",
         "owner_id": SEED_OWNER, "student_id": SEED_STUDENT, "student_name": "Aarav Sen",
         "category": "plumbing", "title": "Geyser leaking in the bathroom",
         "description": "The geyser in Room 204's attached bathroom is leaking from the bottom valve.",
         "priority": "high", "status": "in_progress", "sla_hours": 24,
         "sla_deadline": now_iso(), "sla_breached": False, "resolution_notes": "",
         "created_at": now_iso(), "updated_at": now_iso()},
        {"id": nid("cmp"), "seed": True, "property_id": "prop-green-valley", "property_name": "Green Valley Hostel",
         "owner_id": SEED_OWNER, "student_id": "__tenant_1__", "student_name": "Rohan Das",
         "category": "electrical", "title": "Ceiling fan making noise",
         "description": "The fan in Room 102 wobbles and squeaks at speed 3 and above.",
         "priority": "low", "status": "open", "sla_hours": 72,
         "sla_deadline": now_iso(), "sla_breached": False, "resolution_notes": "",
         "created_at": now_iso(), "updated_at": now_iso()},
    ]
    await db.complaints.insert_many(complaints)

    txns = [
        ("credit", 2500, "Wallet Top-up", 90),
        ("debit", 230, "Food Order - Sunita's Kitchen", 16),
        ("credit", 2000, "Wallet Top-up", 45),
        ("credit", 2000, "Wallet Top-up", 75),
        ("debit", 4900, "Mess Plan - Monthly", 80),
        ("credit", 1500, "Wallet Top-up", 12),
        ("debit", 420, "Food Order - Maa Ki Rasoi", 40),
    ]
    docs = []
    import datetime as _dt
    for ttype, amount, desc, days_ago in txns:
        dt = _dt.datetime.utcnow() - _dt.timedelta(days=days_ago)
        docs.append({"id": nid("txn"), "seed": True, "student_id": SEED_STUDENT, "type": ttype,
                     "amount": amount, "description": desc, "ref_type": "food" if "Food" in desc else ("topup" if ttype == "credit" else "payment"),
                     "ref_id": None, "created_at": dt.isoformat()})
    await db.wallet_txns.insert_many(docs)


async def seed_food() -> None:
    cooks = [
        {"id": "cook-sunita", "seed": True, "name": "Sunita's Kitchen", "tagline": "Home Style Bengali",
         "avatar_url": IMG["m_woman3"], "cuisine": "Bengali · Home Style", "rating": 4.8,
         "orders_count": 120, "delivery_time_mins": 25, "city": "Kolkata"},
        {"id": "cook-maa", "seed": True, "name": "Maa Ki Rasoi", "tagline": "North Indian Thali",
         "avatar_url": IMG["m_woman2"], "cuisine": "North Indian · Thali", "rating": 4.7,
         "orders_count": 98, "delivery_time_mins": 30, "city": "Kolkata"},
        {"id": "cook-neha", "seed": True, "name": "Neha Home Food", "tagline": "Healthy Millet Bowls",
         "avatar_url": IMG["m_woman1"], "cuisine": "Healthy · Continental", "rating": 4.9,
         "orders_count": 150, "delivery_time_mins": 35, "city": "Kolkata"},
    ]
    await db.food_cooks.insert_many(cooks)
    dishes = [
        ("cook-sunita", "Veg Thali (Bengali)", "veg", 120, True, IMG["food1"], 4.8),
        ("cook-sunita", "Rajma Chawal", "veg", 90, True, IMG["food3"], 4.7),
        ("cook-sunita", "Aloo Paratha (2 pc)", "snacks", 60, True, IMG["food4"], 4.6),
        ("cook-sunita", "Fish Curry Meal", "nonveg", 150, False, IMG["food2"], 4.8),
        ("cook-sunita", "Kheer", "desserts", 70, True, IMG["food1"], 4.5),
        ("cook-maa", "Paneer Butter Masala", "veg", 140, True, IMG["food4"], 4.9),
        ("cook-maa", "Dal Makhani + Naan", "veg", 110, True, IMG["food3"], 4.8),
        ("cook-maa", "Butter Naan (2 pc)", "snacks", 40, True, IMG["food2"], 4.6),
        ("cook-maa", "Chicken Biryani", "nonveg", 180, False, IMG["food2"], 4.9),
        ("cook-maa", "Gulab Jamun (2 pc)", "desserts", 60, True, IMG["food1"], 4.7),
        ("cook-neha", "Millet Power Bowl", "veg", 130, True, IMG["food3"], 4.9),
        ("cook-neha", "Garden Salad Bowl", "veg", 110, True, IMG["food4"], 4.7),
        ("cook-neha", "Golgappa (6 pc)", "snacks", 50, True, IMG["food1"], 4.6),
        ("cook-neha", "Masala Chai", "beverages", 30, True, IMG["food2"], 4.8),
        ("cook-neha", "Cold Coffee", "beverages", 80, True, IMG["food3"], 4.5),
    ]
    docs = [{"id": nid("dish"), "seed": True, "cook_id": cid, "name": name, "category": cat,
             "price": price, "veg": veg, "image_url": img, "rating": rating}
            for cid, name, cat, price, veg, img, rating in dishes]
    await db.food_dishes.insert_many(docs)
    # one delivered order matching the wallet debit
    order = {"id": nid("ord"), "seed": True, "student_id": SEED_STUDENT, "cook_id": "cook-sunita",
             "cook_name": "Sunita's Kitchen",
             "items": [{"dish_id": "dish-thali", "name": "Veg Thali (Bengali)", "qty": 1, "price": 120},
                       {"dish_id": "dish-kheer", "name": "Kheer", "qty": 1, "price": 70}],
             "total": 230, "status": "delivered", "payment_method": "wallet", "created_at": now_iso()}
    await db.food_orders.insert_one(order)


async def seed_chats_and_wishlist_and_bookings() -> None:
    now = now_iso()
    conv_owner = {"id": nid("conv"), "seed": True, "participants": [SEED_STUDENT, SEED_OWNER],
                  "participant_info": {SEED_STUDENT: {"name": "Aarav Sen", "role": "student"},
                                       SEED_OWNER: {"name": "Rajesh Kumar", "role": "owner"}},
                  "property_id": "prop-green-valley", "property_name": "Green Valley Hostel",
                  "last_message": "Thank you! I'll reach by Friday 😊", "last_at": now, "created_at": now}
    conv_support = {"id": nid("conv"), "seed": True, "participants": [SEED_STUDENT, "__support__"],
                    "participant_info": {SEED_STUDENT: {"name": "Aarav Sen", "role": "student"},
                                         "__support__": {"name": "Support Team", "role": "support"}},
                    "property_id": None, "property_name": "",
                    "last_message": "You can raise maintenance tickets any time from My Stay → Report.", "last_at": now, "created_at": now}
    await db.conversations.insert_many([conv_owner, conv_support])
    msgs = [
        (conv_owner["id"], SEED_OWNER, "Rajesh Kumar", "Hi! Your room is confirmed. Let me know if you need anything before you move in.", 0),
        (conv_owner["id"], SEED_STUDENT, "Aarav Sen", "Thank you! I'll reach by Friday 😊", 1),
        (conv_support["id"], "__support__", "Support Team", "Welcome to Residential Nexus! Your agreement, bills and rent are all in one place.", 0),
        (conv_support["id"], SEED_STUDENT, "Aarav Sen", "Great, thanks!", 2),
        (conv_support["id"], "__support__", "Support Team", "You can raise maintenance tickets any time from My Stay → Report.", 3),
    ]
    import datetime as _dt
    docs = []
    for conv_id, sender, sname, text, minutes in msgs:
        dt = _dt.datetime.utcnow() - _dt.timedelta(minutes=60 - minutes)
        docs.append({"id": nid("msg"), "seed": True, "conversation_id": conv_id, "sender_id": sender,
                     "sender_name": sname, "text": text, "created_at": dt.isoformat()})
    await db.messages.insert_many(docs)

    wishlist = [
        {"id": nid("wish"), "seed": True, "student_id": SEED_STUDENT, "property_id": "prop-green-valley", "created_at": now},
        {"id": nid("wish"), "seed": True, "student_id": SEED_STUDENT, "property_id": "__wish_pg__", "created_at": now},
        {"id": nid("wish"), "seed": True, "student_id": SEED_STUDENT, "property_id": "__wish_premium__", "created_at": now},
    ]
    props = await db.properties.find({"seed": True}, {"_id": 0, "id": 1, "name": 1}).to_list(20)
    by_name = {p["name"]: p["id"] for p in props}
    wishlist[1]["property_id"] = by_name.get("Cozy PG Near College", wishlist[1]["property_id"])
    wishlist[2]["property_id"] = by_name.get("Premium Shared Accommodation", wishlist[2]["property_id"])
    await db.wishlist.insert_many(wishlist)

    bookings = [
        {"id": nid("bk"), "seed": True, "property_id": "prop-green-valley", "property_name": "Green Valley Hostel",
         "owner_id": SEED_OWNER, "student_id": "__lead_1__", "student_name": "Aditi Sharma",
         "student_email": "aditi.s@example.com", "room_id": None, "room_number": "304", "room_type_pref": "triple",
         "message": "Hi! I am a 2nd year student at Jadavpur. Looking to move in next week.", 
         "move_in_date": today_iso(), "status": "new", "created_at": now, "decided_at": None},
        {"id": nid("bk"), "seed": True, "property_id": "prop-green-valley", "property_name": "Green Valley Hostel",
         "owner_id": SEED_OWNER, "student_id": "__lead_2__", "student_name": "Karan Malhotra",
         "student_email": "karan.m@example.com", "room_id": None, "room_number": "205", "room_type_pref": "single",
         "message": "Internship in Salt Lake from next month. Need a single room.",
         "move_in_date": today_iso(), "status": "new", "created_at": now, "decided_at": None},
        {"id": nid("bk"), "seed": True, "property_id": "prop-green-valley", "property_name": "Green Valley Hostel",
         "owner_id": SEED_OWNER, "student_id": "__lead_3__", "student_name": "Isha Nair",
         "student_email": "isha.n@example.com", "room_id": None, "room_number": "204", "room_type_pref": "double",
         "message": "Transferring colleges — need a 2-sharing room from the 1st.",
         "move_in_date": today_iso(), "status": "new", "created_at": now, "decided_at": None},
    ]
    await db.bookings.insert_many(bookings)


ROOMMATE_ANSWERS = [  # sleep, study, food, cleanliness, noise — for the 9 seeded tenants
    ("early_bird", "silent", "veg", "very_tidy", "quiet"), ("night_owl", "music", "non_veg", "relaxed", "lively"),
    ("flexible", "silent", "veg", "tidy", "quiet"), ("night_owl", "group", "non_veg", "tidy", "moderate"),
    ("early_bird", "silent", "eggetarian", "very_tidy", "moderate"), ("flexible", "music", "any", "tidy", "moderate"),
    ("night_owl", "music", "non_veg", "relaxed", "lively"), ("early_bird", "group", "veg", "tidy", "quiet"),
    ("flexible", "silent", "eggetarian", "very_tidy", "quiet"),
]


async def seed_roommate_profiles() -> None:
    keys = ("sleep", "study", "food", "cleanliness", "noise")
    for i, ans in enumerate(ROOMMATE_ANSWERS):
        sid = f"__tenant_{i}__"
        await db.roommate_profiles.update_one({"student_id": sid}, {"$set": {
            "student_id": sid, "seed": True, "updated_at": now_iso(), **dict(zip(keys, ans))}}, upsert=True)


async def main() -> None:
    await clean_seed()
    await ensure_indexes()
    props = await seed_properties()
    rooms = await seed_rooms(props)
    await seed_stays_and_payments(rooms)
    await seed_complaints_and_wallet()
    await seed_food()
    await seed_chats_and_wishlist_and_bookings()
    await seed_roommate_profiles()
    counts = {c: await db[c].count_documents({"seed": True}) for c in SEED_COLLECTIONS}
    print("seeded:", {k: v for k, v in counts.items() if v})


async def run_seed() -> None:
    await db.open()
    try:
        await main()
    finally:
        await db.close()


if __name__ == "__main__":
    asyncio.run(run_seed())
