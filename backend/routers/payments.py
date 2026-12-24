"""Payments: ledger for rent & bills, Stripe test-mode checkout (Flow B key),
webhook, status polling, demo fallback, cash recording, receipt PDF."""

import os
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from pydantic import BaseModel

from lib.authz import current_member, not_found, owner_member
from lib.db import db
from lib.notify import notify
from routers.operations import template
from pydantic import Field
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


def _stripe_integration():
    try:
        import certifi
        import stripe
        from emergentintegrations.payments.stripe.checkout import (
            CheckoutSessionRequest,
            StripeCheckout,
        )
    except ImportError as exc:
        raise HTTPException(
            status_code=503,
            detail="Stripe checkout dependencies are not installed",
        ) from exc

    # Use certifi's CA bundle for networks where the SDK's default bundle fails.
    stripe.ca_bundle_path = certifi.where()
    return CheckoutSessionRequest, StripeCheckout


async def _email_receipt(payment_id: str) -> None:
    pay = await db.payments.find_one({"id": payment_id, "status": "paid"}, {"_id": 0})
    if not pay:
        return
    user = await db.users.find_one({"user_id": pay["student_id"]}, {"_id": 0, "email": 1, "full_name": 1})
    if not user or not user.get("email"):
        return
    subject, html = receipt_email(pay, (user.get("full_name") or "there").split()[0])
    await send_once(
        f"receipt:{payment_id}",
        "receipt",
        user["email"],
        subject,
        html,
        attachments=[(f"receipt-{payment_id[:8]}.pdf", receipt_pdf(pay))],
    )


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
    docs = await db.payments.find(q, {"_id": 0}).sort("due_date", -1).to_list(None)
    for p in docs:
        p["days_until_due"] = (date.fromisoformat(p["due_date"][:10]) - date.fromisoformat(today_iso())).days
    for entry in docs:
        entry.pop("template", None)
    return docs


@router.get("/owner/payments")
async def owner_payments(property_id: str | None = None, member: dict = Depends(owner_member)):
    await sweep_overdue()
    q: dict = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    if property_id:
        q["property_id"] = property_id
    docs = await db.payments.find(q, {"_id": 0}).sort("due_date", -1).to_list(None)
    for entry in docs:
        entry.pop("template", None)
    return docs


@router.post("/owner/payments", response_model=Payment)
async def create_bill(body: PaymentIn, member: dict = Depends(owner_member)):
    stay = await db.stays.find_one({"id": body.stay_id}, {"_id": 0})
    if not stay or (member["role"] != "admin" and stay["owner_id"] != member["user_id"]):
        raise not_found()
    async with db.atomic(stay["property_id"]):
        stay = await db.stays.find_one({"id": body.stay_id})
        if body.type == "rent" and await db.payments.find_one(
            {"stay_id": body.stay_id, "type": "rent", "rent_month": month_label()}
        ):
            raise HTTPException(409, "Rent already billed this month")
        if stay["status"] == "checked_out":
            raise HTTPException(409, "This stay has ended")
        if round(body.amount, 2) <= 0:
            raise HTTPException(422, "Enter at least one paise")
        try:
            date.fromisoformat(body.due_date)
        except ValueError:
            raise HTTPException(422, "Choose a valid due date")
        label = (
            month_label() if body.type == "rent" else body.description or body.type.replace("_", " ").title()
        )
        pay = Payment(
            student_id=stay["student_id"],
            student_name=stay.get("student_name", ""),
            owner_id=stay["owner_id"],
            property_id=stay["property_id"],
            property_name=stay.get("property_name", ""),
            stay_id=stay["id"],
            type=body.type,
            description=body.description or label,
            amount=round(body.amount, 2),
            due_date=body.due_date,
            rent_month=label if body.type == "rent" else "",
            created_at=now_iso(),
        )
        await db.payments.insert_one(pay.model_dump())
    return pay


@router.post("/owner/payments/generate-rents")
async def generate_rents(member: dict = Depends(owner_member)):
    """Create this month's rent for every active stay that doesn't have one yet."""
    q = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    stays = await db.stays.find({**q, "status": "active"}, {"_id": 0}).to_list(500)
    label = month_label()
    due = next_due_date()
    created = 0
    for s in stays:
        async with db.atomic(s["property_id"]):
            if not await db.stays.find_one({"id": s["id"], "status": "active"}):
                continue
            if (s.get("check_in") or "")[:7] > today_iso()[:7]:
                continue
            exists = await db.payments.find_one({"stay_id": s["id"], "type": "rent", "rent_month": label})
            if exists:
                continue
            pay = Payment(
                student_id=s["student_id"],
                student_name=s.get("student_name", ""),
                owner_id=s["owner_id"],
                property_id=s["property_id"],
                property_name=s.get("property_name", ""),
                stay_id=s["id"],
                type="rent",
                description=f"Rent - {label}",
                amount=s.get("rent_amount", 0),
                due_date=due,
                rent_month=label,
                created_at=now_iso(),
            )
            await db.payments.insert_one(pay.model_dump())
            created += 1
    return {"created": created, "rent_month": label, "due_date": due}


@router.post("/owner/payments/{payment_id}/record-cash")
async def record_cash(payment_id: str, member: dict = Depends(owner_member)):
    pay = await db.payments.find_one({"id": payment_id}, {"_id": 0})
    if not pay or (member["role"] != "admin" and pay["owner_id"] != member["user_id"]):
        raise not_found()
    async with db.atomic("payment:" + payment_id):
        pay = await db.payments.find_one({"id": payment_id})
        if pay["status"] not in ("pending", "overdue") or pay.get("cash_request"):
            raise HTTPException(409, "Already settled or awaiting confirmation")
        if await db.payment_transactions.find_one({"ref_id": payment_id, "status": "initiated", "demo": False}):
            raise HTTPException(409, "Resolve online checkout before collecting cash")
        await db.payments.update_one(
            {"id": payment_id},
            {"$set": {"cash_request": new_id(), "requested_at": now_iso(), "collector": member["user_id"]}},
        )
        await notify(
            pay["student_id"],
            "Confirm cash payment",
            f"{pay['property_name']} · ₹{pay['amount']}",
            "/student/stay",
        )
    return {"ok": True}


class CashAnswer(BaseModel):
    request_id: str
    accept: bool
    signature: str = Field(default="", max_length=120)


@router.post("/student/payments/{pid}/cash")
async def answer_cash(pid: str, body: CashAnswer, member: dict = Depends(current_member)):
    async with db.atomic("payment:" + pid):
        pay = await db.payments.find_one(
            {
                "id": pid,
                "student_id": member["user_id"],
                "cash_request": body.request_id,
                "status": {"$in": ["pending", "overdue"]},
            }
        )
        if not pay or not body.request_id:
            raise not_found()
        changes = {"cash_request": None, "cash_answered": now_iso()}
        if body.accept:
            if (
                not body.signature.strip()
                or body.signature.strip().casefold() != member["full_name"].strip().casefold()
            ):
                raise HTTPException(422, "Sign using your registered name")
            t = await template(pay)
            changes.update(
                status="paid",
                method="cash",
                paid_date=today_iso(),
                signature=body.signature.strip(),
                transaction_id=body.request_id,
                template=t,
                manual=t.get("manual", False),
            )
        await db.payments.update_one({"id": pid}, {"$set": changes})
        await notify(
            pay["owner_id"],
            "Cash confirmed" if body.accept else "Cash disputed",
            f"{pay['student_name']} · ₹{pay['amount']}",
            f"/owner/properties/{pay['property_id']}?tab=payments",
        )
    if body.accept and not changes["manual"]:
        schedule_receipt(pid)
    return {"ok": True}


# ---- Stripe checkout --------------------------------------------------------


class DemoCompleteIn(BaseModel):
    session_id: str


async def _create_checkout(
    request: Request, kind: str, amount: float, user_id: str, ref_id: str | None, origin_url: str
) -> CheckoutOut:
    if not origin_url.startswith(("http://", "https://")):
        raise HTTPException(status_code=422, detail="origin_url must be an absolute URL")
    txn = {
        "session_id": "",
        "kind": kind,
        "ref_id": ref_id or "",
        "user_id": user_id,
        "amount": round(amount, 2),
        "currency": "inr",
        "status": "initiated",
        "payment_status": "pending",
        "demo": False,
        "created_at": now_iso(),
        "updated_at": now_iso(),
    }
    api_key = os.environ.get("STRIPE_API_KEY", "")
    if not api_key:
        # No Stripe key configured — demo fallback: settle instantly when the
        # frontend calls /payments/demo-complete with this session id.
        txn["session_id"] = f"demo_{new_id()}"
        txn["demo"] = True
        await db.payment_transactions.insert_one(dict(txn))
        return CheckoutOut(checkout_url=None, session_id=txn["session_id"], demo=True)
    try:
        CheckoutSessionRequest, StripeCheckout = _stripe_integration()
        sc = StripeCheckout(api_key=api_key, webhook_url=f"{str(request.base_url)}api/webhook/stripe")
        session = await sc.create_checkout_session(
            CheckoutSessionRequest(
                amount=round(amount, 2),
                currency="inr",
                success_url=f"{origin_url}/payment/success?session_id={{CHECKOUT_SESSION_ID}}",
                cancel_url=f"{origin_url}/payment/cancel",
                metadata={"kind": kind, "ref_id": ref_id or "", "user_id": user_id},
            )
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Stripe checkout failed: {exc}")
    txn["session_id"] = session.session_id
    await db.payment_transactions.insert_one(dict(txn))
    return CheckoutOut(checkout_url=session.url, session_id=session.session_id)


@router.post("/payments/checkout", response_model=CheckoutOut)
async def create_checkout(body: CheckoutIn, request: Request, member: dict = Depends(current_member)):
    # amounts always resolved server-side — never accepted from the client
    if body.payment_id:
        async with db.atomic("payment:" + body.payment_id):
            pay = await db.payments.find_one({"id": body.payment_id}, {"_id": 0})
            allowed = pay and (pay["student_id"] == member["user_id"] or member["role"] == "admin")
            if not pay or not allowed:
                raise not_found()
            if pay.get("cash_request"):
                raise HTTPException(409, "Confirm or dispute the cash request first")
            if pay["status"] not in ("pending", "overdue"):
                raise HTTPException(status_code=409, detail="This payment is already settled")
            return await _create_checkout(
                request, "payment", float(pay["amount"]), member["user_id"], pay["id"], body.origin_url
            )
    if body.wallet_package:
        amount = WALLET_PACKAGES.get(body.wallet_package)
        if not amount:
            raise HTTPException(status_code=422, detail="Unknown wallet package")
        return await _create_checkout(
            request, "wallet", amount, member["user_id"], body.wallet_package, body.origin_url
        )
    raise HTTPException(status_code=422, detail="payment_id or wallet_package required")


async def _fulfil(session_id: str) -> None:
    txn = await db.payment_transactions.find_one({"session_id": session_id})
    if not txn or txn.get("payment_status") == "paid":
        return
    send = False
    key = "payment:" + txn["ref_id"] if txn["kind"] == "payment" else "wallet:" + session_id
    async with db.atomic(key):
        txn = await db.payment_transactions.find_one({"session_id": session_id})
        if txn.get("payment_status") == "paid":
            return
        if txn.get("demo") and txn["kind"] == "payment":
            charge = await db.payments.find_one({"id": txn["ref_id"]})
            if not charge or charge.get("cash_request") or charge["status"] not in ("pending", "overdue"):
                raise HTTPException(409, "This payment is already settled or under review.")
        await db.payment_transactions.update_one(
            {"session_id": session_id, "payment_status": {"$ne": "paid"}},
            {"$set": {"status": "completed", "payment_status": "paid", "updated_at": now_iso()}},
        )
        if txn.get("kind") == "payment" and txn.get("ref_id"):
            pay = await db.payments.find_one({"id": txn["ref_id"]})
            if not pay:
                return
            t = await template(pay)
            changed = await db.payments.update_one(
                {"id": txn["ref_id"], "status": {"$ne": "paid"}},
                {
                    "$set": {
                        "status": "paid",
                        "paid_date": today_iso(),
                        "template": t,
                        "manual": t.get("manual", False),
                        "cash_request": None,
                        "method": "demo" if txn.get("demo") else "stripe",
                        "transaction_id": session_id,
                    }
                },
            )
            send = changed.modified_count and not t.get("manual")
        elif txn.get("kind") == "wallet" and txn.get("user_id"):
            t = WalletTxn(
                student_id=txn["user_id"],
                type="credit",
                amount=float(txn.get("amount", 0)),
                description="Wallet Top-up",
                ref_type="topup",
                ref_id=session_id,
                created_at=now_iso(),
            )
            await db.wallet_txns.insert_one(t.model_dump())
    if send:
        schedule_receipt(txn["ref_id"])


@router.get("/payments/status/{session_id}")
async def payment_status(session_id: str):
    """Unauthenticated by design — returns only session/status fields (no PII)."""
    txn = await db.payment_transactions.find_one({"session_id": session_id})
    if not txn:
        raise HTTPException(status_code=404, detail="Transaction not found")
    api_key = os.environ.get("STRIPE_API_KEY", "")
    if txn.get("payment_status") != "paid" and not txn.get("demo") and api_key:
        try:  # webhook fallback — whichever path completes first wins
            _, StripeCheckout = _stripe_integration()
            sc = StripeCheckout(api_key=api_key, webhook_url="https://webhook.internal/api/webhook/stripe")
            st = await sc.get_checkout_status(session_id)
            if st.payment_status == "paid":
                await _fulfil(session_id)
                txn = await db.payment_transactions.find_one({"session_id": session_id})
        except Exception:
            pass  # transient Stripe error — fall through to whatever's in DB
    return {
        "session_id": txn["session_id"],
        "status": txn.get("status"),
        "payment_status": txn.get("payment_status"),
    }


@router.post("/payments/demo-complete")
async def demo_complete(body: DemoCompleteIn, member: dict = Depends(current_member)):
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
    api_key = os.environ.get("STRIPE_API_KEY", "")
    if not api_key:
        raise HTTPException(status_code=503, detail="Stripe not configured")
    _, StripeCheckout = _stripe_integration()
    sc = StripeCheckout(api_key=api_key, webhook_url=f"{str(request.base_url)}api/webhook/stripe")
    try:
        wh = await sc.handle_webhook(body, signature)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid webhook signature")
    if wh.event_type == "checkout.session.completed" and wh.payment_status == "paid":
        await _fulfil(wh.session_id)
    elif wh.event_type in ("checkout.session.async_payment_failed", "checkout.session.expired"):
        state = "failed" if "failed" in wh.event_type else "expired"
        await db.payment_transactions.update_one(
            {"session_id": wh.session_id, "payment_status": {"$ne": "paid"}},
            {"$set": {"status": state, "payment_status": state, "updated_at": now_iso()}},
        )
    return {"status": "ok"}


# ---- receipts ---------------------------------------------------------------


@router.get("/pdf/receipt/{payment_id}")
async def download_receipt(payment_id: str, member: dict = Depends(current_member)):
    pay = await db.payments.find_one({"id": payment_id}, {"_id": 0})
    if not pay:
        raise not_found()
    allowed = (
        member["role"] == "admin"
        or pay["student_id"] == member["user_id"]
        or pay["owner_id"] == member["user_id"]
    )
    if not allowed:
        raise not_found()
    if pay["status"] != "paid":
        raise HTTPException(409, "Payment has not been confirmed")
    if pay.get("manual"):
        stored = await db.read_owner_file(pay["receipt_file"]) if pay.get("receipt_file") else None
        if not stored:
            raise HTTPException(409, "Waiting for the owner to upload the receipt")
        pdf = stored[0]
    else:
        pdf = receipt_pdf(pay)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="receipt-{payment_id[:8]}.pdf"'},
    )
