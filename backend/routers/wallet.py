"""Wallet: balance from credit/debit txns, summary stats, top-up via Stripe."""

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from lib.authz import current_member
from lib.db import db
from lib.util import month_label, today_iso
from models.nexus import WalletState, WalletTxn
from routers.payments import WALLET_PACKAGES, _create_checkout

router = APIRouter()


class TopupIn(BaseModel):
    package: str
    origin_url: str


@router.get("/wallet", response_model=WalletState)
async def my_wallet(member: dict = Depends(current_member)):
    q = {} if member["role"] == "admin" else {"student_id": member["user_id"]}
    txns = await db.wallet_txns.find(q, {"_id": 0}).sort("created_at", -1).to_list(500)
    balance = sum(t["amount"] if t["type"] == "credit" else -t["amount"] for t in txns)
    added = sum(t["amount"] for t in txns if t["type"] == "credit")
    spent = sum(t["amount"] for t in txns if t["type"] == "debit")
    spent_this = sum(
        t["amount"] for t in txns
        if t["type"] == "debit" and (t.get("created_at") or "")[:7] == today_iso()[:7]
    )
    return WalletState(
        balance=round(balance, 2), total_added=round(added, 2), total_spent=round(spent, 2),
        spent_this_month=round(spent_this, 2), transactions=[WalletTxn(**t) for t in txns],
    )


@router.post("/wallet/topup")
async def topup(body: TopupIn, request: Request, member: dict = Depends(current_member)):
    amount = WALLET_PACKAGES.get(body.package)
    if not amount:
        raise HTTPException(status_code=422, detail="Unknown wallet package")
    return await _create_checkout(request, "wallet", amount, member["user_id"], body.package, body.origin_url)
