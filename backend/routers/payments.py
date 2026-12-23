"""Payments: ledger for rent & bills, Stripe test-mode checkout (Flow B key),
webhook, status polling, demo fallback, cash recording, receipt PDF."""

import os
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from pydantic import BaseModel

from lib.authz import current_member, not_found, owner_member
from lib.db import db, atomic
from lib.email import receipt_email, send_once
from lib.pdfgen import receipt_pdf
from lib.util import month_label, next_due_date, now_iso, today_iso
from models.nexus import CheckoutIn, CheckoutOut, Payment, PaymentIn, WalletTxn, new_id

router = APIRouter()

WALLET_PACKAGES: dict[str, float] = {
    "topup_500": 500.0,
    "topup_1000": 1000.0,
    "topup_2000": 2000.0,
    "topup_5000": 5000.0,
}


_bg: set = set()


def minor_units(amount):
    from decimal import Decimal, ROUND_HALF_UP
    return int((Decimal(str(amount))*100).quantize(Decimal("1"),rounding=ROUND_HALF_UP))


async def settle_session(session):
    if session.get("payment_status")!="paid":
        return
    txn = await db.payment_transactions.find_one({"session_id":session["id"],"demo":False})
    if not txn:
        raise HTTPException(409,"Unknown checkout")
    if (session.get("currency")!=txn["currency"] or session.get("amount_total")!=minor_units(txn["amount"])
        or (session.get("metadata") or {}).get("user_id")!=txn["user_id"]):
        raise HTTPException(409,"Checkout details do not match")
    await _fulfil(session["id"])


async def _email_receipt(payment_id: str) -> None:
    pay = await db.payments.find_one({"id": payment_id, "status": "paid"}, {"_id": 0})
    if not pay:
        return
    user = await db.users.find_one({"user_id": pay["student_id"]}, {"_id": 0, "email": 1, "full_name": 1})
    if not user or not user.get("email"):
        return
    subject, html = receipt_email(pay, (user.get("full_name") or "there").split()[0])
    await send_once(f"receipt:{payment_id}", "receipt", user["email"], subject, html,
                    attachments=[(f"receipt-{payment_id[:8]}.pdf", receipt_pdf(pay))])


def schedule_receipt(payment_id: str) -> None:
    """Fire-and-forget receipt email (idempotent per payment)."""
    import asyncio
    t = asyncio.create_task(_email_receipt(payment_id))
    _bg.add(t)
    t.add_done_callback(_bg.discard)


async def sweep_overdue() -> None:
    await db.payments.update_many(
        {"status": "pending", "due_date": {"$lt": today_iso()}},
        {"$set": {"status": "overdue"}},
    )


# ---- student / owner ledgers ------------------------------------------------

@router.get("/student/payments")
async def student_payments(member: dict = Depends(current_member)):
    await sweep_overdue()
    q = {} if member["role"] == "admin" else {"student_id": member["user_id"]}
    docs = await db.payments.find(q, {"_id": 0}).sort("due_date", -1).to_list(500)
    for p in docs:
        p["days_until_due"] = (date.fromisoformat(p["due_date"][:10]) - date.fromisoformat(today_iso())).days
    return docs


@router.get("/owner/payments")
async def owner_payments(property_id: str | None = None, member: dict = Depends(owner_member)):
    await sweep_overdue()
    q: dict = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    if property_id:
        q["property_id"] = property_id
    docs = await db.payments.find(q, {"_id": 0}).sort("due_date", -1).to_list(1000)
    return docs


@router.post("/owner/payments", response_model=Payment)
async def create_bill(body: PaymentIn, member: dict = Depends(owner_member)):
    stay = await db.stays.find_one({"id": body.stay_id}, {"_id": 0})
    if not stay or (member["role"] != "admin" and stay["owner_id"] != member["user_id"]):
        raise not_found()
    label = month_label() if body.type == "rent" else body.description or body.type.replace("_", " ").title()
    pay = Payment(
        student_id=stay["student_id"], student_name=stay.get("student_name", ""),
        owner_id=stay["owner_id"], property_id=stay["property_id"],
        property_name=stay.get("property_name", ""), stay_id=stay["id"],
        type=body.type, description=body.description or label, amount=body.amount,
        due_date=body.due_date, rent_month=label if body.type == "rent" else "",
        created_at=now_iso(),
    )
    await db.payments.insert_one(pay.model_dump())
    return pay


@router.post("/owner/payments/generate-rents")
@atomic
async def generate_rents(member: dict = Depends(owner_member)):
    """Create this month's rent for every active stay that doesn't have one yet."""
    q = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    stays = await db.stays.find({**q, "status": "active"}, {"_id": 0}).to_list(500)
    label = month_label()
    due = next_due_date()
    created = 0
    for s in stays:
        exists = await db.payments.find_one(
            {"stay_id": s["id"], "type": "rent", "rent_month": label})
        if exists:
            continue
        pay = Payment(
            student_id=s["student_id"], student_name=s.get("student_name", ""), owner_id=s["owner_id"],
            property_id=s["property_id"], property_name=s.get("property_name", ""), stay_id=s["id"],
            type="rent", description=f"Rent - {label}", amount=s.get("rent_amount", 0),
            due_date=due, rent_month=label, created_at=now_iso(),
        )
        await db.payments.insert_one(pay.model_dump())
        created += 1
    return {"created": created, "rent_month": label, "due_date": due}


@router.post("/owner/payments/{payment_id}/record-cash")
@atomic
async def record_cash(payment_id: str, member: dict = Depends(owner_member)):
    pay = await db.payments.find_one({"id": payment_id}, {"_id": 0})
    if not pay or (member["role"] != "admin" and pay["owner_id"] != member["user_id"]):
        raise not_found()
    if pay["status"] not in ("pending","overdue"):
        raise HTTPException(status_code=409, detail="Already paid")
    await db.payments.update_one({"id": payment_id},
                                 {"$set": {"status": "paid", "paid_date": today_iso(), "method": "cash"}})
    schedule_receipt(payment_id)
    return {"ok": True}


# ---- Stripe checkout --------------------------------------------------------

class DemoCompleteIn(BaseModel):
    session_id: str


async def _create_checkout(request: Request, kind: str, amount: float, user_id: str,
                           ref_id: str | None, origin_url: str) -> CheckoutOut:
    if not origin_url.startswith(("http://", "https://")):
        raise HTTPException(status_code=422, detail="origin_url must be an absolute URL")
    txn = {
        "session_id": "", "kind": kind, "ref_id": ref_id or "", "user_id": user_id,
        "amount": round(amount, 2), "currency": "inr",
        "status": "initiated", "payment_status": "pending",
        "demo": False, "created_at": now_iso(), "updated_at": now_iso(),
    }
    api_key = os.environ.get("STRIPE_API_KEY", "")
    if not api_key:
        if os.getenv("APP_ENV") not in ("development","test"):
            raise HTTPException(503,"Online payments are unavailable")
        # No Stripe key configured — demo fallback: settle instantly when the
        # frontend calls /payments/demo-complete with this session id.
        txn["session_id"] = f"demo_{new_id()}"
        txn["demo"] = True
        await db.payment_transactions.insert_one(dict(txn))
        return CheckoutOut(checkout_url=None, session_id=txn["session_id"], demo=True)
    try:
        import asyncio
        import stripe
        origin = os.getenv("APP_URL","").rstrip("/")
        if not origin or not os.getenv("STRIPE_WEBHOOK_SECRET"):
            raise HTTPException(503,"Online payments are not configured")
        session = await asyncio.to_thread(stripe.checkout.Session.create,api_key=api_key,mode="payment",
            success_url=f"{origin}/payment/success?session_id={{CHECKOUT_SESSION_ID}}",
            cancel_url=f"{origin}/payment/cancel",
            line_items=[dict(quantity=1,price_data=dict(currency="inr",unit_amount=minor_units(txn["amount"]),
                        product_data={"name":"Residential Nexus "+kind}))],
            metadata={"kind":kind,"ref_id":ref_id or "","user_id":user_id})
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(502,"Could not start payment. Please retry.")
    txn["session_id"]=session.id
    await db.payment_transactions.insert_one(dict(txn))
    return CheckoutOut(checkout_url=session.url, session_id=session.id)


@router.post("/payments/checkout", response_model=CheckoutOut)
async def create_checkout(body: CheckoutIn, request: Request, member: dict = Depends(current_member)):
    # amounts always resolved server-side — never accepted from the client
    if body.payment_id:
        pay = await db.payments.find_one({"id": body.payment_id}, {"_id": 0})
        allowed = pay and (pay["student_id"] == member["user_id"] or member["role"] == "admin")
        if not pay or not allowed:
            raise not_found()
        if pay["status"] not in ("pending","overdue"):
            raise HTTPException(status_code=409, detail="This payment is already settled")
        return await _create_checkout(request, "payment", float(pay["amount"]), member["user_id"],
                                      pay["id"], body.origin_url)
    if body.wallet_package:
        amount = WALLET_PACKAGES.get(body.wallet_package)
        if not amount:
            raise HTTPException(status_code=422, detail="Unknown wallet package")
        return await _create_checkout(request, "wallet", amount, member["user_id"],
                                      body.wallet_package, body.origin_url)
    raise HTTPException(status_code=422, detail="payment_id or wallet_package required")


@atomic
async def _fulfil(session_id: str) -> None:
    txn = await db.payment_transactions.find_one({"session_id": session_id})
    if not txn or txn.get("payment_status") == "paid":
        return
    await db.payment_transactions.update_one(
        {"session_id": session_id, "payment_status": {"$ne": "paid"}},
        {"$set": {"status": "completed", "payment_status": "paid", "updated_at": now_iso()}},
    )
    if txn.get("kind") == "payment" and txn.get("ref_id"):
        effect = await db.payments.update_one(
            {"id": txn["ref_id"], "status": {"$in":["pending","overdue"]}},
            {"$set": {"status": "paid", "paid_date": today_iso(),
                      "method": "demo" if txn.get("demo") else "stripe", "transaction_id": session_id}},
        )
        if not effect.matched_count:
            await db.payment_transactions.update_one({"session_id":session_id},{"$set":{"status":"refund_required"}})
            from lib.notify import notify_admins
            await notify_admins("Refund review required",f"Duplicate settlement for invoice {txn['ref_id']}","/admin/reservations")
            return
        schedule_receipt(txn["ref_id"])
    elif txn.get("kind") == "wallet" and txn.get("user_id"):
        t = WalletTxn(student_id=txn["user_id"], type="credit", amount=float(txn.get("amount", 0)),
                      description="Wallet Top-up", ref_type="topup", ref_id=session_id, created_at=now_iso())
        await db.wallet_txns.insert_one(t.model_dump())


@router.get("/payments/status/{session_id}")
async def payment_status(session_id: str):
    """Unauthenticated by design — returns only session/status fields (no PII)."""
    txn = await db.payment_transactions.find_one({"session_id": session_id})
    if not txn:
        raise HTTPException(status_code=404, detail="Transaction not found")
    return {"session_id": txn["session_id"], "status": txn.get("status"),
            "payment_status": txn.get("payment_status")}


@router.post("/payments/demo-complete")
async def demo_complete(body: DemoCompleteIn, member: dict = Depends(current_member)):
    if os.getenv("APP_ENV") not in ("development","test"):
        raise not_found()
    txn = await db.payment_transactions.find_one({"session_id": body.session_id})
    if not txn or txn.get("user_id") != member["user_id"]:
        raise not_found()
    if not txn.get("demo"):
        raise HTTPException(status_code=409, detail="This transaction requires Stripe checkout")
    await _fulfil(body.session_id)
    return {"ok": True, "payment_status": "paid"}


@router.post("/webhook/stripe")
async def stripe_webhook(request: Request):
    body = await request.body()
    signature = request.headers.get("stripe-signature", "")
    import stripe
    import json
    secret=os.getenv("STRIPE_WEBHOOK_SECRET")
    if not secret:
        raise HTTPException(503,"Webhook not configured")
    try:
        stripe.WebhookSignature.verify_header(body.decode(),signature,secret,tolerance=300)
        event=json.loads(body)
    except Exception:
        raise HTTPException(400,"Invalid webhook signature")
    session=event["data"]["object"]
    if event["type"] in ("checkout.session.completed","checkout.session.async_payment_succeeded"):
        await settle_session(session)
    elif event["type"] in ("checkout.session.expired","checkout.session.async_payment_failed"):
        state="expired" if event["type"].endswith("expired") else "failed"
        await db.payment_transactions.update_one({"session_id":session["id"],"payment_status":"pending"},
                {"$set":{"status":state,"payment_status":state,"updated_at":now_iso()}})
    return {"status": "ok"}


# ---- receipts ---------------------------------------------------------------

@router.get("/pdf/receipt/{payment_id}")
async def download_receipt(payment_id: str, member: dict = Depends(current_member)):
    pay = await db.payments.find_one({"id": payment_id}, {"_id": 0})
    if not pay:
        raise not_found()
    allowed = (member["role"] == "admin" or pay["student_id"] == member["user_id"]
               or pay["owner_id"] == member["user_id"])
    if not allowed:
        raise not_found()
    pdf = receipt_pdf(pay)
    return Response(content=pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="receipt-{payment_id[:8]}.pdf"'})
