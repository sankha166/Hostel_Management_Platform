"""Payments: ledger for rent & bills, Stripe Checkout,
webhook, status polling, demo fallback, cash recording, receipt PDF."""

import os
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from pydantic import BaseModel

from lib.authz import current_member, not_found, owner_member
from lib.db import db
from lib.notify import notify
from lib.payment_docs import (
    MAX_ENCODED,
    decode_upload,
    normalize_document,
    render_signature,
    save_attachment,
    student_link,
)
from starlette.concurrency import run_in_threadpool
from routers.operations import template
from routers.messages import booking_event
from pydantic import Field, SecretStr
from routers import payment_signatures
from lib.email import receipt_email, send_once
from lib.pdfgen import receipt_pdf
from lib.receipts import payment_stamp, payment_method
from lib.util import month_label, next_due_date, now_iso, today_iso
from models.nexus import CheckoutIn, CheckoutOut, Payment, PaymentIn, WalletTxn, new_id

router = APIRouter()
router.include_router(payment_signatures.router)

WALLET_PACKAGES: dict[str, float] = {
    "topup_500": 500.0,
    "topup_1000": 1000.0,
    "topup_2000": 2000.0,
    "topup_5000": 5000.0,
}


_bg: set = set()


def _stripe_integration():
    try:
        import stripe
    except ImportError as exc:
        raise HTTPException(503, "Install requirements-stripe.txt for online checkout") from exc
    return stripe


def _paise(amount: float) -> int:
    return int(Decimal(str(amount)) * 100)


def _matches_transaction(session, txn: dict) -> bool:
    return (
        session.id == txn["session_id"]
        and session.payment_status == "paid"
        and session.amount_total == _paise(txn["amount"])
        and session.currency == txn["currency"]
        and not txn.get("demo")
    )


async def _email_receipt(payment_id: str) -> None:
    pay = await db.payments.find_one({"id": payment_id, "status": "paid"}, {"_id": 0})
    if not pay or pay.get("manual"):
        return
    pay = await receipt_record(pay)
    user = await db.users.find_one({"user_id": pay["student_id"]}, {"_id": 0, "email": 1, "full_name": 1})
    if not user or not user.get("email"):
        return
    subject, html = receipt_email(pay, (user.get("full_name") or "there").split()[0])
    pdf = await run_in_threadpool(receipt_pdf, pay)
    await send_once(
        f"receipt:{payment_id}",
        "receipt",
        user["email"],
        subject,
        html,
        attachments=[(f"receipt-{payment_id[:8]}.pdf", pdf)],
    )


def schedule_receipt(payment_id: str) -> None:
    """Fire-and-forget receipt email (idempotent per payment)."""
    import asyncio

    t = asyncio.create_task(_email_receipt(payment_id))
    _bg.add(t)
    t.add_done_callback(_bg.discard)


# ---- student / owner ledgers ------------------------------------------------


@router.get("/student/payments")
async def student_payments(member: dict = Depends(current_member)):
    q = {} if member["role"] == "admin" else {"student_id": member["user_id"]}
    await db.mark_overdue(q, today_iso())
    docs = await db.payments.find(q, {"template": 0}).sort("due_date", -1).to_list(None)
    for p in docs:
        p["days_until_due"] = (date.fromisoformat(p["due_date"][:10]) - date.fromisoformat(today_iso())).days
    return docs


@router.get("/owner/payments")
async def owner_payments(property_id: str | None = None, member: dict = Depends(owner_member)):
    q: dict = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    if property_id:
        q["property_id"] = property_id
    await db.mark_overdue(q, today_iso())
    docs = await db.payments.find(q, {"template": 0}).sort("due_date", -1).to_list(None)
    from lib.inventory import attach_students

    await attach_students(docs)
    stay_ids = list({p["stay_id"] for p in docs if p.get("stay_id")})
    if stay_ids:
        stays = await db.stays.find(
            {**q, "id": {"$in": stay_ids}}, {"id": 1, "room_number": 1, "bed": 1}
        ).to_list(None)
        by_stay = {s["id"]: s for s in stays}
        for row in docs:
            stay = by_stay.get(row.get("stay_id"), {})
            row["room_number"] = stay.get("room_number", "")
            row["bed"] = stay.get("bed")
    return docs


@router.post("/owner/payments/{payment_id}/reminder")
async def remind_payment(payment_id: str, member: dict = Depends(owner_member)):
    scope = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    async with db.atomic("payment:" + payment_id):
        pay = await db.payments.find_one({"id": payment_id, **scope})
        if not pay:
            raise not_found()
        if (
            pay["status"] not in ("pending", "overdue")
            or pay.get("review_pending")
            or pay.get("cash_request")
        ):
            raise HTTPException(409, "This charge is settled or awaiting confirmation")
        today = today_iso()
        if pay.get("reminder_date") == today:
            raise HTTPException(409, "A reminder has already been sent today")
        await notify(
            pay["student_id"],
            "Payment reminder",
            f"{pay['description']} · ₹{pay['amount']:,.2f} · Due {pay['due_date']}",
            student_link(pay),
            "warning",
        )
        await db.payments.update_one({"id": payment_id, **scope}, {"$set": {"reminder_date": today}})
    return {"ok": True}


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
            period=body.period.strip(),
            amount=round(body.amount, 2),
            due_date=body.due_date,
            rent_month=label if body.type == "rent" else "",
            created_at=now_iso(),
        )
        await db.payments.insert_one(pay.model_dump())
        await notify(
            pay.student_id,
            "New charge",
            f"{pay.description} · ₹{pay.amount:,.2f}",
            student_link(pay.model_dump()),
        )
    return pay


@router.post("/owner/payments/generate-rents")
async def generate_rents(member: dict = Depends(owner_member), property_id: str | None = None):
    """Create this month's rent for every active stay that doesn't have one yet."""
    q = {} if member["role"] == "admin" else {"owner_id": member["user_id"]}
    if property_id:
        from routers.properties import _own_property

        await _own_property(member, property_id)
        q["property_id"] = property_id
    stays = await db.stays.find({**q, "status": "active"}, {"_id": 0}).to_list(None)
    label = month_label()
    due = next_due_date()
    created = 0
    for s in stays:
        async with db.atomic(s["property_id"]):
            s = await db.stays.find_one({"id": s["id"], "status": "active"})
            if not s:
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
            await notify(
                pay.student_id, "Rent due", f"{label} · ₹{pay.amount:,.2f}", "/student/stay?tab=rent"
            )
            created += 1
    return {"created": created, "rent_month": label, "due_date": due}


@router.post("/student/payments/{pid}/request-cash")
async def request_collection(pid: str, member: dict = Depends(current_member)):
    # A preference only. The payment stays open until the owner actually takes cash.
    async with db.atomic("payment:" + pid):
        pay = await db.payments.find_one({"id": pid, "student_id": member["user_id"]})
        if not pay:
            raise not_found()
        await check_open(pay)
        if not pay.get("cash_collection_requested"):
            await db.payments.update_one({"id": pid}, {"$set": {"cash_collection_requested": now_iso()}})
            await notify(
                pay["owner_id"],
                "Cash collection requested",
                f"{pay['student_name']} · {pay['description']} · ₹{pay['amount']:,.2f}",
                f"/owner/properties/{pay['property_id']}?tab=payments&payment={pid}",
            )
    return {"ok": True}


class Approval(BaseModel):
    saved_signature_id: str = Field(default="", max_length=64)
    password: SecretStr = SecretStr("")
    strokes: list[list[tuple[int, int]]] = Field(default_factory=list, max_length=100)
    receipt: str = Field(default="", max_length=MAX_ENCODED)


class CashCollection(Approval):
    received: bool
    amount: float = Field(gt=0, allow_inf_nan=False)
    manual: bool
    signature_required: bool


async def check_saved_signature(body: Approval, uid):
    # Password attempt accounting must survive a failed payment transaction.
    if body.saved_signature_id:
        if body.strokes:
            raise HTTPException(422, "Choose one signature method")
        await payment_signatures.confirm_password(uid, body.password)


async def approval_files(body: Approval, member, *, signed=True):
    """Apply the same receipt validation and owner signature checks to cash and transfers."""
    mark = {
        "approval_id": new_id(), "approval_method": "confirmed", "approved_at": now_iso(),
        "approved_by": member["user_id"], "approver_name": member.get("full_name", "Property owner"),
    }
    if signed:
        if body.saved_signature_id:
            signature = await payment_signatures.approval_mark(member["user_id"], body.saved_signature_id)
        else:
            signature = render_signature(body.strokes)
        mark.update(approval_method="saved" if body.saved_signature_id else "drawn",
                    approval_file=await save_attachment(db, signature))
    receipt = None
    if body.receipt:
        receipt = await run_in_threadpool(normalize_document, decode_upload(body.receipt), as_pdf=True)
    return mark, receipt


async def cash_options(pid, member, *, collecting=False):
    query = {"id": pid}
    if member["role"] != "admin":
        query["owner_id"] = member["user_id"]
    pay = await db.payments.find_one(query)
    if not pay:
        raise not_found()
    # An unresolved request from the old countersign flow must be verified by the owner too.
    await check_open({**pay, "cash_request": None})
    # Hold the property's settings stable until the outer payment transaction commits.
    if collecting:
        async with db.atomic(pay["property_id"]):
            return pay, await cash_policy(pay)
    return pay, await cash_policy(pay)


async def cash_policy(pay):
    prop = await db.properties.find_one({"id": pay["property_id"], "owner_id": pay["owner_id"]})
    if not prop:
        raise not_found()
    rules = prop.get("rules", {})
    return dict(amount=pay["amount"], signature_required=not rules.get("auto_verify", True),
                manual=rules.get("receipt", {}).get("manual", False))


@router.get("/owner/payments/{pid}/cash-options")
async def cash_details(pid: str, member: dict = Depends(owner_member)):
    _, options = await cash_options(pid, member)
    return options


@router.post("/owner/payments/{pid}/record-cash")
async def record_cash(pid: str, body: CashCollection, member: dict = Depends(owner_member)):
    await check_saved_signature(body, member["user_id"])
    if not body.received:
        raise HTTPException(422, "Confirm receipt of the full cash amount.")
    async with db.atomic("payment:" + pid):
        pay, options = await cash_options(pid, member, collecting=True)
        if any(getattr(body, key) != value for key, value in options.items()):
            raise HTTPException(409, "The charge or payment settings changed. Reopen the payment.")
        mark, receipt = await approval_files(body, member, signed=options["signature_required"])
        await db.payments.update_one({"id": pid}, {"$set": {
            **mark, "collector": member["user_id"], "cash_answered": None, "signature": "",
        }})
        send = await settle(pay, "cash", new_id(), verified=True, receipt=receipt)
    if send:
        schedule_receipt(pid)
    return {"ok": True, "status": "paid", "receipt_pending": not send and not receipt}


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
        if not demo_enabled():
            raise HTTPException(
                503, "Online checkout is unavailable. Use a listed payment account or contact your host."
            )
        # No Stripe key configured — demo fallback: settle instantly when the
        # frontend calls /payments/demo-complete with this session id.
        txn["session_id"] = f"demo_{new_id()}"
        txn["demo"] = True
        await db.payment_transactions.insert_one(dict(txn))
        return CheckoutOut(checkout_url=None, session_id=txn["session_id"], demo=True)
    stripe = _stripe_integration()
    origin_url = (os.getenv("APP_URL") or origin_url).rstrip("/")
    try:
        session = await stripe.StripeClient(api_key).v1.checkout.sessions.create_async({
            "mode": "payment",
            "line_items": [{
                "price_data": {
                    "currency": txn["currency"],
                    "unit_amount": _paise(txn["amount"]),
                    "product_data": {"name": "Wallet top-up" if kind == "wallet" else "Hostel payment"},
                },
                "quantity": 1,
            }],
            "success_url": f"{origin_url}/payment/success?session_id={{CHECKOUT_SESSION_ID}}",
            "cancel_url": f"{origin_url}/payment/cancel",
            "metadata": {"kind": kind, "ref_id": ref_id or "", "user_id": user_id},
        })
    except stripe.StripeError as exc:
        raise HTTPException(502, "Stripe checkout is unavailable. Please retry.") from exc
    txn["session_id"] = session.id
    txn["checkout_url"] = session.url
    await db.payment_transactions.insert_one(dict(txn))
    return CheckoutOut(checkout_url=session.url, session_id=session.id)


@router.post("/payments/checkout", response_model=CheckoutOut)
async def create_checkout(body: CheckoutIn, request: Request, member: dict = Depends(current_member)):
    # amounts always resolved server-side — never accepted from the client
    if body.payment_id:
        async with db.atomic("payment:" + body.payment_id):
            pay = await db.payments.find_one({"id": body.payment_id}, {"_id": 0})
            allowed = pay and (pay["student_id"] == member["user_id"] or member["role"] == "admin")
            if not pay or not allowed:
                raise not_found()
            existing = await db.payment_transactions.find_one(
                {
                    "ref_id": body.payment_id,
                    "kind": "payment",
                    "user_id": member["user_id"],
                    "status": "initiated",
                    "demo": False,
                }
            )
            if (
                existing
                and existing.get("checkout_url")
                and pay["status"] in ("pending", "overdue")
                and not pay.get("review_pending")
                and not pay.get("cash_request")
            ):
                return CheckoutOut(checkout_url=existing["checkout_url"], session_id=existing["session_id"])
            await check_open(pay)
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
            if (
                not charge
                or charge.get("review_pending")
                or charge.get("cash_request")
                or charge["status"] not in ("pending", "overdue")
            ):
                raise HTTPException(409, "This payment is already settled or under review.")
        await db.payment_transactions.update_one(
            {"session_id": session_id, "payment_status": {"$ne": "paid"}},
            {"$set": {"status": "completed", "payment_status": "paid", "updated_at": now_iso()}},
        )
        if txn.get("kind") == "payment" and txn.get("ref_id"):
            pay = await db.payments.find_one({"id": txn["ref_id"]})
            if not pay:
                return
            send = await settle(pay, "demo" if txn.get("demo") else "stripe", session_id)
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
            stripe = _stripe_integration()
            st = await stripe.StripeClient(api_key).v1.checkout.sessions.retrieve_async(session_id)
            if _matches_transaction(st, txn):
                await _fulfil(session_id)
                txn = await db.payment_transactions.find_one({"session_id": session_id})
        except Exception:
            pass  # transient Stripe error — fall through to whatever's in DB
    return {
        "session_id": txn["session_id"],
        "status": txn.get("status"),
        "payment_status": (
            "review"
            if txn.get("kind") == "payment"
            and await db.payments.find_one({"id": txn["ref_id"], "review_pending": True})
            else txn.get("payment_status")
        ),
    }


@router.post("/payments/demo-complete")
async def demo_complete(body: DemoCompleteIn, member: dict = Depends(current_member)):
    txn = await db.payment_transactions.find_one({"session_id": body.session_id})
    if not txn or txn.get("user_id") != member["user_id"]:
        raise not_found()
    if not demo_enabled() or not txn.get("demo"):
        raise HTTPException(status_code=409, detail="This transaction requires Stripe checkout")
    await _fulfil(body.session_id)
    return await payment_status(body.session_id)


@router.post("/webhook/stripe")
async def stripe_webhook(request: Request):
    body = await request.body()
    signature = request.headers.get("stripe-signature", "")
    api_key = os.environ.get("STRIPE_API_KEY", "")
    if not api_key:
        raise HTTPException(status_code=503, detail="Stripe not configured")
    secret = os.getenv("STRIPE_WEBHOOK_SECRET")
    if not secret:
        raise HTTPException(503, "Stripe webhook is not configured")
    stripe = _stripe_integration()
    try:
        event = stripe.Webhook.construct_event(body, signature, secret)
    except (ValueError, stripe.SignatureVerificationError) as exc:
        raise HTTPException(400, "Invalid Stripe webhook") from exc
    session = event.data.object
    if event.type in ("checkout.session.completed", "checkout.session.async_payment_succeeded"):
        txn = await db.payment_transactions.find_one({"session_id": session.id})
        if txn and _matches_transaction(session, txn):
            await _fulfil(session.id)
    elif event.type in ("checkout.session.async_payment_failed", "checkout.session.expired"):
        state = "failed" if "failed" in event.type else "expired"
        await db.payment_transactions.update_one(
            {"session_id": session.id, "payment_status": {"$ne": "paid"}},
            {"$set": {"status": state, "payment_status": state, "updated_at": now_iso()}},
        )
    return {"status": "ok"}


# ---- receipts ---------------------------------------------------------------


async def room_snapshot(pay: dict) -> dict:
    """Match only this tenant and property. A pre-allocation deposit may have no room."""
    match = {key: pay[key] for key in ("property_id", "student_id", "owner_id") if key in pay}
    if len(match) != 3:
        return {}
    row = None
    if pay.get("stay_id"):
        row = await db.stays.find_one({**match, "id": pay["stay_id"]}, {"room_number": 1, "bed": 1})
    elif pay.get("booking_id"):
        row = await db.bookings.find_one({**match, "id": pay["booking_id"]}, {"room_number": 1, "bed": 1})
    return {key: (row or {}).get(key) for key in ("room_number", "bed")}


async def receipt_record(pay: dict) -> dict:
    room = pay.get("receipt_room")
    if room is None or (pay.get("booking_id") and pay.get("stay_id")):
        # Once a deposit becomes a stay, show the allotted room instead of the original hold.
        allocation = await room_snapshot(pay)
        if allocation.get("room_number") or room is None:
            room = allocation
    return {**room, **pay}


async def authorized_receipt(payment_id: str, member: dict) -> dict:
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
    return pay


@router.get("/receipts/{payment_id}")
async def check_receipt(payment_id: str, response: Response, member: dict = Depends(current_member)):
    # The QR contains only a link. Enforce the same access checks as the PDF.
    pay = await receipt_record(await authorized_receipt(payment_id, member))
    response.headers["Cache-Control"] = "private, no-store"
    stamp, time = payment_stamp(pay)
    show_method = (pay.get("template") or {}).get("method", True)
    return {
        "id": pay["id"], "amount": pay["amount"], "date": stamp, "time": time,
        "tenant": pay.get("student_name"), "property": pay.get("property_name"),
        "room": pay.get("room_number"), "bed": pay.get("bed"),
        "description": pay.get("description"), "demo": pay.get("method") == "demo",
        "method": payment_method(pay) if show_method else None,
        "reference": pay.get("transaction_id") if show_method else None,
        "available": not pay.get("manual") or bool(pay.get("receipt_file")),
    }


@router.get("/pdf/receipt/{payment_id}")
async def download_receipt(payment_id: str, member: dict = Depends(current_member)):
    pay = await authorized_receipt(payment_id, member)
    if pay.get("manual"):
        stored = await db.read_owner_file(pay["receipt_file"]) if pay.get("receipt_file") else None
        if not stored:
            raise HTTPException(409, "Waiting for the owner to upload the receipt")
        pdf = stored[0]
    else:
        pdf = await run_in_threadpool(receipt_pdf, await receipt_record(pay))
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={
            "Cache-Control": "private, no-store",
            "Content-Disposition": f'attachment; filename="receipt-{payment_id[:8]}.pdf"',
        },
    )


def demo_enabled():
    return os.getenv("APP_ENV", "").lower() in ("development", "test", "local") and not os.getenv(
        "STRIPE_API_KEY"
    )


async def require_deposit_profile(pay):
    if pay["type"] == "deposit":
        if pay.get("booking_id"):
            if not await db.booking_submissions.find_one({"id": pay["booking_id"]}):
                raise HTTPException(409, "Submit your student profile in My Stay first.")
        else:
            if pay.get("stay_id"):
                reviewed = await db.bookings.find_one({"stay_id": pay["stay_id"], "student_id": pay["student_id"],
                    "status": "approved", "submitted": True, "reviewed_at": {"$ne": None}})
                if reviewed and reviewed.get("reviewed_at"):
                    return
            from routers.admission import summary, vault

            user = await db.users.find_one({"user_id": pay["student_id"]})
            if not user or not summary(user, await vault(pay["student_id"]))["ready"]:
                raise HTTPException(
                    409, "Complete your student profile and documents before paying a deposit."
                )


async def check_open(pay, release=False):
    if not release:
        await require_deposit_profile(pay)
    if pay["status"] not in ("pending", "overdue") or pay.get("review_pending") or pay.get("cash_request"):
        raise HTTPException(409, "Already settled or awaiting confirmation")
    if await db.payment_transactions.find_one({"ref_id": pay["id"], "status": "initiated", "demo": False}):
        raise HTTPException(409, "Online checkout is still open. Complete it or wait for expiry.")


async def settle(pay, method, ref, verified=False, account=None, receipt=None):
    """Single transition for gateway, owner-verified cash and reviewed transfers under the payment lock."""
    if pay["status"] not in ("pending", "overdue"):
        return False
    prop = await db.properties.find_one({"id": pay["property_id"]}) or {}
    if not account and (not verified or method == "cash") and pay.get("review_note"):
        # An earlier returned transfer is no longer evidence for a different method.
        await db.payments.update_one(
            {"id": pay["id"]},
            {
                "$set": {
                    "proof_file": None,
                    "student_note": "",
                    "proof_type": None,
                    "account_label": "",
                    "receipt_account": {},
                    "review_reference": "",
                    "review_method": "",
                    "review_at": None,
                    "review_id": "",
                }
            },
        )
    if not verified and (
        account
        or not prop.get("rules", {}).get("auto_verify", True)
        or (pay.get("booking_id") and prop.get("status") != "active")
    ):
        await db.payments.update_one(
            {"id": pay["id"]},
            {
                "$set": dict(
                    status="pending",
                    cash_collection_requested=None,
                    review_pending=True,
                    review_method=method,
                    review_reference=ref,
                    review_at=now_iso(),
                    review_id=new_id(),
                    manual=prop.get("rules", {}).get("receipt", {}).get("manual", False),
                    account_label=account or "",
                    review_note="",
                )
            },
        )
        if pay.get("booking_id"):
            b = await db.bookings.find_one({"id": pay["booking_id"]})
            await booking_event(b, "Deposit submitted for payment review.", student=True)
        await notify(
            pay["owner_id"],
            "Verify payment",
            f"{pay['student_name']} · ₹{pay['amount']}",
            f"/owner/properties/{pay['property_id']}?tab=payments&payment={pay['id']}",
        )
        return False
    if pay.get("booking_id"):
        async with db.atomic(pay["property_id"]):
            b = await db.bookings.find_one(
                {"id": pay["booking_id"], "payment_id": pay["id"], "status": "holding"}
            )
            if not b:
                raise HTTPException(409, "Reservation unavailable")
            await db.bookings.update_one({"id": b["id"]}, {"$set": {"deposit_paid": True}})
            await booking_event(
                b, "Security deposit confirmed. " + (
                    "Complete the required compatibility survey before room assignment."
                    if b.get("survey_pending") else "The owner will review documents and assign a room."
                )
            )
            await notify(
                pay["owner_id"],
                "Deposit paid · Survey pending" if b.get("survey_pending") else "Ready for allocation",
                pay["student_name"],
                f"/owner/properties/{pay['property_id']}?tab=requests",
            )
    t = await template(pay)
    manual = (
        pay.get("manual", t.get("manual", False)) if pay.get("review_pending") else t.get("manual", False)
    )
    if receipt and not manual:
        raise HTTPException(409, "Automatic receipts are enabled")
    attachment = {"receipt_file": await save_attachment(db, receipt)} if receipt else {}
    await db.payments.update_one(
        {"id": pay["id"]},
        {
            "$set": dict(
                status="paid",
                paid_date=today_iso(),
                paid_at=now_iso(),
                receipt_room=await room_snapshot(pay),
                receipt_account=pay.get("receipt_account", {}) if verified and method in ("bank", "upi", "qr") else {},
                method=method,
                transaction_id=ref,
                cash_request=None,
                cash_collection_requested=None,
                template=t,
                manual=manual,
                **attachment,
                review_pending=False,
                review_note="",
            )
        },
    )
    if pay["type"] == "deposit" and pay.get("stay_id"):
        await db.notifications.update_many(
            {"user_id": pay["student_id"], "link": "/student/stay?tab=bills&payment=" + pay["id"]},
            {"$set": {"read": True}},
        )
    if pay.get("cash_collection_requested"):
        await db.notifications.update_many(
            {"user_id": pay["owner_id"], "title": "Cash collection requested",
             "link": f"/owner/properties/{pay['property_id']}?tab=payments&payment={pay['id']}"},
            {"$set": {"read": True}},
        )
    await notify(
        pay["student_id"],
        "Payment confirmed",
        f"{pay['description']} · ₹{pay['amount']:,.2f}" + (" · Cash" if method == "cash" else "")
        + (" · Receipt pending" if manual and not receipt else " · Receipt available"),
        student_link(pay),
        "success",
    )
    if not pay.get("review_pending") or (manual and not receipt):
        await notify(
            pay["owner_id"],
            "Receipt needed" if manual and not receipt else "Payment received",
            f"{pay['student_name']} · ₹{pay['amount']:,.2f}",
            f"/owner/properties/{pay['property_id']}?tab=payments&payment={pay['id']}",
            "warning" if manual and not receipt else "success",
        )
    return not manual


@router.get("/student/payments/{pid}/accounts")
async def payment_options(pid: str, member: dict = Depends(current_member)):
    pay = await db.payments.find_one({"id": pid, "student_id": member["user_id"]})
    if not pay:
        raise not_found()
    return dict(
        accounts=await db.collection_accounts.find({"property_id": pay["property_id"]}, {"_id": 0})
        .sort("primary", -1)
        .to_list(None),
        amount=pay["amount"],
        cash_requested=bool(pay.get("cash_collection_requested")),
        demo=demo_enabled(),
        gateway=bool(os.getenv("STRIPE_API_KEY")),
    )


@router.get("/payments/{pid}/document/{kind}")
async def payment_document(pid: str, kind: str, member: dict = Depends(current_member)):
    pay = await db.payments.find_one({"id": pid})
    # Older charges can still have a private supporting attachment.
    if not pay or kind not in ("proof", "invoice", "approval"):
        raise not_found()
    owner = pay["owner_id"] == member["user_id"]
    if not owner and (kind == "approval" or pay["student_id"] != member["user_id"]):
        raise not_found()
    fid = pay.get(kind + "_file")
    stored = await db.read_owner_file(fid) if fid else None
    if not stored:
        raise not_found()
    data, mime = stored
    ext = {"image/png": "png", "image/jpeg": "jpg", "application/pdf": "pdf"}[mime]
    return Response(
        data,
        media_type=mime,
        headers={
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": f'attachment; filename="{kind}-{pid[:8]}.{ext}"',
        },
    )


def transfer_snapshot(account: dict) -> dict:
    # Never copy the full bank account, UPI address or QR image to the ledger.
    if account["kind"] == "bank":
        return {"ending": account["number"][-4:], "ifsc": account["ifsc"], "holder": account.get("holder")}
    if account["kind"] == "upi":
        user, _, bank = account["upi"].partition("@")
        return {"upi": user[:1] + "****@" + bank[:64]}
    return {}


class Transfer(BaseModel):
    note: str = Field(default="", max_length=500)
    proof: str = Field(default="", max_length=MAX_ENCODED)
    account_id: str
    reference: str = Field(pattern=r"^[a-zA-Z0-9-]{6,48}$")


@router.post("/student/payments/{pid}/transfer")
async def transfer(pid: str, body: Transfer, member: dict = Depends(current_member)):
    ref = body.reference.upper()
    async with db.atomic("payment:" + pid), db.atomic("utr:" + ref):
        pay = await db.payments.find_one({"id": pid, "student_id": member["user_id"]})
        if not pay:
            raise not_found()
        await check_open(pay)
        account = await db.collection_accounts.find_one(
            {"id": body.account_id, "property_id": pay["property_id"]}
        )
        if not account:
            raise not_found()
        if await db.payments.find_one(
            {
                "owner_id": pay["owner_id"],
                "review_reference": ref,
                "$or": [{"review_pending": True}, {"status": "paid"}],
            }
        ):
            raise HTTPException(409, "Reference already submitted")
        doc = None
        if body.proof:
            doc = await run_in_threadpool(normalize_document, decode_upload(body.proof), as_pdf=False)
        proof_id = await save_attachment(db, doc) if doc else None
        await db.payments.update_one(
            {"id": pid},
            {
                "$set": {
                    "proof_file": proof_id,
                    "student_note": body.note.strip(),
                    "receipt_account": transfer_snapshot(account),
                    "proof_type": doc[1] if doc else None,
                }
            },
        )
        await settle(pay, account["kind"], ref, account=account["label"])
    return {"ok": True}


class Review(Approval):
    review_id: str = Field(default="", max_length=100)
    accept: bool
    reference: str
    note: str = Field(default="", max_length=250)


@router.post("/owner/payments/{pid}/review")
async def review_payment(pid: str, body: Review, member: dict = Depends(owner_member)):
    if body.accept:
        await check_saved_signature(body, member["user_id"])
    async with db.atomic("payment:" + pid):
        pay = await db.payments.find_one(
            {
                "id": pid,
                "owner_id": member["user_id"],
                "review_pending": True,
                "review_reference": body.reference,
                "status": {"$in": ["pending", "overdue"]},
            }
        )
        if not pay:
            raise not_found()
        if pay.get("review_id", "") != body.review_id:
            raise HTTPException(409, "This submission changed. Reopen the review.")
        if not body.accept:
            if not pay.get("account_label") or not body.note.strip():
                raise HTTPException(422, "Only unverified transfers can be returned with a reason.")
            await db.payments.update_one(
                {"id": pid}, {"$set": {"review_pending": False, "review_note": body.note}}
            )
            if pay.get("booking_id"):
                b = await db.bookings.find_one({"id": pay["booking_id"]})
                await booking_event(b, "Please check your deposit reference. " + body.note)
            await notify(pay["student_id"], "Check payment reference", body.note, student_link(pay))
            return {"ok": True}
        mark, receipt = await approval_files(body, member)
        await db.payments.update_one({"id": pid}, {"$set": mark})
        send = await settle(pay, pay["review_method"], body.reference, verified=True, receipt=receipt)
    if send:
        schedule_receipt(pid)
    return {"ok": True}


@router.post("/bookings/{bid}/release")
async def release(bid: str, member: dict = Depends(current_member)):
    b = await db.bookings.find_one({"id": bid, "status": "holding"})
    if not b or member["user_id"] not in (b["student_id"], b["owner_id"]):
        raise not_found()
    async with db.atomic("payment:" + b["payment_id"]), db.atomic(b["property_id"]):
        pay = await db.payments.find_one({"id": b["payment_id"]})
        await check_open(pay, release=True)
        await db.payments.update_one({"id": pay["id"]}, {"$set": {"status": "waived"}})
        await db.bookings.update_one(
            {"id": bid},
            {"$set": {"status": "rejected", "survey_pending": False, "decision": "Reservation released", "decided_at": now_iso()}},
        )
        if b.get("survey_pending"):
            await db.notifications.update_many(
                {"user_id": b["student_id"], "link": "/student/roommates?invitation=" + bid}, {"$set": {"read": True}}
            )
        await booking_event(b, "Unpaid deposit reservation released.", student=member["role"] == "student")
        await notify(
            b["student_id"] if member["user_id"] == b["owner_id"] else b["owner_id"],
            "Reservation released",
            b["property_name"],
            "/messages",
        )
    return {"ok": True}
