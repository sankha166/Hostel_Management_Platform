"""Property policies and private receipts."""

import base64
import io
import re
import httpx
from datetime import date
from typing import Annotated, Literal
from fastapi import APIRouter, Depends, HTTPException, UploadFile, Response
from pydantic import BaseModel, Field, model_validator
from PIL import Image
from lib.payment_docs import MAX_UPLOAD, normalize_document, save_attachment, student_link
from starlette.concurrency import run_in_threadpool
from lib.db import db
from lib.authz import owner_member, not_found
from lib.notify import notify
from lib.pdfgen import receipt_pdf
from lib.util import today_iso
from models.nexus import new_id
from routers.properties import _own_property

router = APIRouter()


class Offer(BaseModel):
    percent: int = Field(ge=1, le=99)
    start: date
    end: date

    @model_validator(mode="after")
    def dates(self):
        if self.end < self.start:
            raise ValueError("End date is before start date")
        return self


class Template(BaseModel):
    brand: str = Field(default="", max_length=38)
    gst: str = Field(default="", pattern=r"^([0-9A-Z]{15})?$")
    color: str = Field(default="#1765C0", pattern=r"^#[0-9a-fA-F]{6}$")
    footer: str = Field(default="", max_length=80)
    logo: str = Field(default="", max_length=280000)
    method: bool = True
    category: bool = True
    manual: bool = False

    @model_validator(mode="after")
    def image(self):
        if self.logo:
            try:
                raw = base64.b64decode(self.logo, validate=True)
                with Image.open(io.BytesIO(raw), formats=("PNG", "JPEG")) as im:
                    if im.width * im.height > 2000000:
                        raise ValueError()
                    im.load()
            except Exception:
                raise ValueError("Use a PNG or JPEG logo up to 200 KB and 2 megapixels")
        return self


class Rules(BaseModel):
    listed: bool = True
    reminders: bool = True
    quick: bool = False
    house_rules: list[Annotated[str, Field(min_length=1, max_length=250)]] = Field(
        default_factory=list, max_length=40
    )
    auto_verify: bool = True
    deposits: dict[str, Annotated[float, Field(ge=0, le=10000000, allow_inf_nan=False)]] = Field(
        default_factory=dict, max_length=500
    )
    offers: dict[str, Offer] = Field(default_factory=dict, max_length=501)
    receipt: Template = Field(default_factory=Template)


@router.put("/owner/properties/{pid}/rules")
async def save_rules(pid: str, body: Rules, member: dict = Depends(owner_member)):
    async with db.atomic(pid):
        await _own_property(member, pid)
        await db.properties.update_one(
            {"id": pid},
            {"$set": {"listed": body.listed, "rules": body.model_dump(mode="json", exclude={"listed"})}},
        )
        return {"ok": True}


@router.post("/owner/properties/{pid}/preview")
async def preview(pid: str, body: Template, member: dict = Depends(owner_member)):
    p = await _own_property(member, pid)
    return Response(
        receipt_pdf(
            dict(
                id="PREVIEW",
                student_name="Sample tenant",
                property_name=p["name"],
                amount=4500,
                method="cash",
                paid_date=today_iso(),
                type="rent",
                description="Sample monthly rent",
                template=body.model_dump(),
            )
        ),
        media_type="application/pdf",
    )


async def template(pay):
    prop = await db.properties.find_one({"id": pay["property_id"]})
    return (prop or {}).get("rules", {}).get("receipt", {})


@router.post("/owner/payments/{pid}/receipt")
async def upload_receipt(pid: str, file: UploadFile, member: dict = Depends(owner_member)):
    pay = await db.payments.find_one({"id": pid, "status": "paid"})
    if not pay or (member["role"] != "admin" and member["user_id"] != pay["owner_id"]):
        raise not_found()
    if not pay.get("manual"):
        raise HTTPException(409, "Automatic receipt already issued")
    doc = await run_in_threadpool(normalize_document, await file.read(MAX_UPLOAD + 1), as_pdf=True)
    async with db.atomic("payment:" + pid):
        current = await db.payments.find_one({"id": pid, "status": "paid", "manual": True})
        if not current or current.get("receipt_file"):
            raise HTTPException(409, "Receipt already issued or unavailable")
        fid = await save_attachment(db, doc)
        await db.payments.update_one({"id": pid}, {"$set": {"receipt_file": fid}})
        await notify(pay["student_id"], "Receipt available", pay["description"], student_link(pay), "success")
    return {"ok": True}


@router.post("/owner/payments/{pid}/invoice")
async def upload_invoice(pid: str, file: UploadFile, member: dict = Depends(owner_member)):
    scope = {"id": pid, "owner_id": member["user_id"]}
    if not await db.payments.find_one(scope):
        raise not_found()
    doc = await run_in_threadpool(normalize_document, await file.read(MAX_UPLOAD + 1), as_pdf=True)
    async with db.atomic("payment:" + pid):
        pay = await db.payments.find_one(scope)
        if not pay or pay.get("invoice_file") or pay["status"] == "waived":
            raise HTTPException(409, "Bill already uploaded or unavailable")
        fid = await save_attachment(db, doc)
        await db.payments.update_one(scope, {"$set": {"invoice_file": fid}})
        await notify(pay["student_id"], "Bill attached", pay["description"], student_link(pay))
    return {"ok": True}


class Account(BaseModel):
    kind: Literal["bank", "upi", "qr"]
    account_type: Literal["savings", "current"] = "savings"
    primary: bool = False
    label: str = Field(min_length=1, max_length=48)
    holder: str = Field(default="", max_length=80)
    number: str = Field(default="", pattern=r"^([0-9]{6,24})?$")
    ifsc: str = Field(default="", pattern=r"^([A-Z]{4}0[A-Z0-9]{6})?$")
    upi: str = Field(default="", pattern=r"^([A-Za-z0-9._-]+@[A-Za-z0-9.-]+)?$")
    qr: str = Field(default="", max_length=280000)

    @model_validator(mode="after")
    def validate_route(self):
        if (
            not self.label.strip()
            or (self.kind == "bank" and not (self.holder.strip() and self.number and self.ifsc))
            or (self.kind == "upi" and not self.upi)
            or (self.kind == "qr" and not self.qr)
        ):
            raise ValueError("Enter complete payment details")
        if self.qr:
            Template(logo=self.qr)
        return self


@router.get("/owner/bank-directory/{ifsc}")
async def bank_directory(ifsc: str, member: dict = Depends(owner_member)):
    code = ifsc.upper()
    if not re.fullmatch(r"[A-Z]{4}0[A-Z0-9]{6}", code):
        raise HTTPException(422, "Enter a valid IFSC format")
    # Only the public branch code is sent; account numbers and names never leave this API.
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            response = await client.get(f"https://ifsc.razorpay.com/{code}")
        if response.status_code == 404:
            raise HTTPException(404, "IFSC not found in the bank directory")
        response.raise_for_status()
        row = response.json()
        return {"bank": row.get("BANK", ""), "branch": row.get("BRANCH", ""), "address": row.get("ADDRESS", "")}
    except (httpx.HTTPError, ValueError):
        raise HTTPException(503, "Bank directory unavailable. Check the IFSC and try again.")


@router.get("/owner/properties/{pid}/accounts")
async def accounts(pid: str, member: dict = Depends(owner_member)):
    await _own_property(member, pid)
    rows = await db.collection_accounts.find({"property_id": pid}, {"_id": 0}).sort("primary", -1).to_list(None)
    # Owners see masked account numbers; the authorized student payment endpoint
    # retains the required transfer details.
    for row in rows:
        if row.get("number"):
            row["number"] = "•••• " + row["number"][-4:]
    return rows


@router.post("/owner/properties/{pid}/accounts")
async def add_account(pid: str, body: Account, member: dict = Depends(owner_member)):
    async with db.atomic(pid):
        await _own_property(member, pid)
        if await db.collection_accounts.count_documents({"property_id": pid}) >= 10:
            raise HTTPException(409, "Remove an unused account first.")
        fields = {"bank": {"holder", "number", "ifsc", "account_type"}, "upi": {"upi"}, "qr": {"qr"}}[body.kind]
        primary = body.primary or not await db.collection_accounts.count_documents({"property_id": pid})
        aid = new_id()
        await db.collection_accounts.insert_one(
            dict(id=aid, property_id=pid, primary=primary, **body.model_dump(include=fields | {"kind", "label"}))
        )
        if primary:
            await db.collection_accounts.update_many({"property_id": pid, "id": {"$ne": aid}}, {"$set": {"primary": False}})
    return {"ok": True}


@router.post("/owner/properties/{pid}/accounts/{aid}/primary")
async def prefer_account(pid: str, aid: str, member: dict = Depends(owner_member)):
    async with db.atomic(pid):
        await _own_property(member, pid)
        if not await db.collection_accounts.find_one({"id": aid, "property_id": pid}):
            raise not_found()
        await db.collection_accounts.update_many({"property_id": pid}, {"$set": {"primary": False}})
        await db.collection_accounts.update_one({"id": aid, "property_id": pid}, {"$set": {"primary": True}})
    return {"ok": True}


@router.delete("/owner/properties/{pid}/accounts/{aid}")
async def remove_account(pid: str, aid: str, member: dict = Depends(owner_member)):
    async with db.atomic(pid):
        await _own_property(member, pid)
        await db.collection_accounts.delete_one({"id": aid, "property_id": pid})
        if not await db.collection_accounts.find_one({"property_id": pid, "primary": True}):
            first = await db.collection_accounts.find_one({"property_id": pid})
            if first:
                await db.collection_accounts.update_one({"id": first["id"], "property_id": pid}, {"$set": {"primary": True}})
    return {"ok": True}
