"""Property policies and private receipts."""

import base64
import io
from datetime import date
from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, UploadFile, Response
from pydantic import BaseModel, Field, model_validator
from PIL import Image
from pypdf import PdfReader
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
    advances: dict[str, Annotated[float, Field(ge=0, le=10000000, allow_inf_nan=False)]] = Field(
        default_factory=dict, max_length=500
    )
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
    data = await file.read(5 * 1024 * 1024 + 1)
    if len(data) > 5 * 1024 * 1024:
        raise HTTPException(413, "PDF exceeds 5 MB")
    try:
        pdf = PdfReader(io.BytesIO(data), strict=True)
        if not data.startswith(b"%PDF-") or pdf.is_encrypted or not len(pdf.pages):
            raise ValueError()
    except Exception:
        raise HTTPException(422, "Choose an unencrypted PDF receipt")
    async with db.atomic("payment:" + pid):
        fid = new_id()
        result = await db.payments.update_one(
            {"id": pid, "receipt_file": {"$exists": False}}, {"$set": {"receipt_file": fid}}
        )
        if not result.modified_count:
            raise HTTPException(409, "Receipt already issued")
        async with db.connection() as conn:
            await conn.execute(
                "INSERT INTO rn_file_objects(file_id,content,content_type) VALUES (%s,%s,'application/pdf')",
                (fid, data),
            )
        await notify(pay["student_id"], "Receipt available", pay["description"], "/student/stay?tab=rent")
    return {"ok": True}
