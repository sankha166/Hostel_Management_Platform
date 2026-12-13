"""Food hub: home cooks, menu, wallet-paid orders."""

from fastapi import APIRouter, Depends, HTTPException

from lib.authz import current_member
from lib.db import db
from lib.util import now_iso
from models.nexus import FoodCook, FoodDish, FoodOrder, OrderIn, WalletTxn, new_id

router = APIRouter()

CATEGORIES = [
    {"id": "veg", "label": "Veg Meals", "emoji": "🥗"},
    {"id": "nonveg", "label": "Non-Veg", "emoji": "🍗"},
    {"id": "snacks", "label": "Snacks", "emoji": "🥟"},
    {"id": "desserts", "label": "Desserts", "emoji": "🍮"},
    {"id": "beverages", "label": "Beverages", "emoji": "🍵"},
]


@router.get("/food/cooks")
async def list_cooks():
    return await db.food_cooks.find({}, {"_id": 0}).sort("rating", -1).to_list(50)


@router.get("/food/categories")
async def list_categories():
    return CATEGORIES


@router.get("/food/menu")
async def list_menu(category: str | None = None, cook_id: str | None = None):
    q: dict = {}
    if category and category != "all":
        q["category"] = category
    if cook_id:
        q["cook_id"] = cook_id
    dishes = await db.food_dishes.find(q, {"_id": 0}).sort("rating", -1).to_list(200)
    cooks = {c["id"]: c for c in await db.food_cooks.find({}, {"_id": 0}).to_list(50)}
    for d in dishes:
        c = cooks.get(d["cook_id"], {})
        d["cook_name"] = c.get("name", "")
        d["cook_avatar"] = c.get("avatar_url", "")
    return dishes


@router.get("/food/orders")
async def my_orders(member: dict = Depends(current_member)):
    q = {} if member["role"] == "admin" else {"student_id": member["user_id"]}
    return await db.food_orders.find(q, {"_id": 0}).sort("created_at", -1).to_list(100)


@router.post("/food/orders", response_model=FoodOrder)
async def place_order(body: OrderIn, member: dict = Depends(current_member)):
    if member["role"] != "student":
        raise HTTPException(status_code=403, detail="Students only")
    cook = await db.food_cooks.find_one({"id": body.cook_id}, {"_id": 0})
    if not cook:
        raise HTTPException(status_code=404, detail="Cook not found")
    items: list[dict] = []
    total = 0.0
    for it in body.items:
        dish = await db.food_dishes.find_one({"id": it.dish_id}, {"_id": 0})
        if not dish:
            raise HTTPException(status_code=404, detail=f"Dish {it.dish_id} not found")
        line = {"dish_id": dish["id"], "name": dish["name"], "qty": it.qty, "price": dish["price"]}
        items.append(line)
        total += dish["price"] * it.qty
    txns = await db.wallet_txns.find({"student_id": member["user_id"]}, {"_id": 0}).to_list(500)
    balance = sum(t["amount"] if t["type"] == "credit" else -t["amount"] for t in txns)
    if balance < total:
        raise HTTPException(status_code=402, detail=f"Insufficient wallet balance (₹{balance:,.0f} < ₹{total:,.0f}) — top up first")
    order = FoodOrder(
        student_id=member["user_id"], cook_id=body.cook_id, cook_name=cook.get("name", ""),
        items=items, total=round(total, 2), status="placed", payment_method="wallet",
        created_at=now_iso(),
    )
    await db.food_orders.insert_one(order.model_dump())
    debit = WalletTxn(student_id=member["user_id"], type="debit", amount=round(total, 2),
                      description=f"Food Order - {cook.get('name', '')}", ref_type="food",
                      ref_id=order.id, created_at=now_iso())
    await db.wallet_txns.insert_one(debit.model_dump())
    await db.food_cooks.update_one({"id": body.cook_id}, {"$inc": {"orders_count": 1}})
    return order
