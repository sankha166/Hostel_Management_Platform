"""Minimal PDF generation (reportlab) — agreement letters & rent receipts."""

import io

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

VIOLET = colors.HexColor("#7C3AED")
NAVY = colors.HexColor("#1E1235")
MUTED = colors.HexColor("#6B5E82")


def _money(v) -> str:
    try:
        return f"Rs. {float(v):,.2f}"
    except (TypeError, ValueError):
        return "Rs. 0"


def _header(c: canvas.Canvas, title: str, subtitle: str, template=None) -> float:
    template = template or {}
    w, h = A4
    c.setFillColor(colors.HexColor(template["color"]) if template.get("color") else VIOLET)
    c.rect(0, h - 34 * mm, w, 34 * mm, stroke=0, fill=1)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 20)
    c.drawString(18 * mm, h - 16 * mm, (template.get("brand") or "Residential Nexus")[:32])
    if template.get("logo"):
        import base64
        from reportlab.lib.utils import ImageReader

        c.drawImage(
            ImageReader(io.BytesIO(base64.b64decode(template["logo"]))),
            w - 40 * mm,
            h - 30 * mm,
            26 * mm,
            26 * mm,
            preserveAspectRatio=True,
            mask="auto",
        )
    c.setFont("Helvetica", 10)
    c.drawString(18 * mm, h - 22 * mm, "Find · Book · Live Better — managed accommodation operating system")
    c.setFont("Helvetica-Bold", 14)
    c.drawString(18 * mm, h - 29 * mm, title)
    y = h - 44 * mm
    c.setFillColor(NAVY)
    c.setFont("Helvetica-Bold", 12)
    c.drawString(18 * mm, y, subtitle)
    return y - 8 * mm


def _kv(c: canvas.Canvas, y: float, label: str, value: str) -> float:
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 9)
    c.drawString(18 * mm, y, label.upper())
    c.setFillColor(NAVY)
    c.setFont("Helvetica-Bold", 11)
    c.drawString(60 * mm, y, value[:70])
    return y - 7.5 * mm


def _footer(c: canvas.Canvas) -> None:
    w, h = A4
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 8)
    c.drawString(18 * mm, 14 * mm, "Residential Nexus | Generated from the platform record.")
    c.setStrokeColor(colors.HexColor("#E9E3F5"))
    c.line(18 * mm, 18 * mm, w - 18 * mm, 18 * mm)


def agreement_pdf(stay: dict, prop: dict, owner_name: str) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    y = _header(
        c, "Room Agreement / Allotment Letter", f"Agreement for {stay.get('student_name', 'Resident')}"
    )
    lines = [
        ("Property", (prop or {}).get("name") or stay.get("property_name", "")),
        ("Address", (prop or {}).get("address", "-")),
        ("City", (prop or {}).get("city", "-")),
        (
            "Room",
            f"{stay.get('room_number', '-')} (Floor {stay.get('floor', '-')}, {stay.get('room_type', '')} sharing)",
        ),
        ("Bed", str(stay.get("bed") or "-")),
        ("Signed by", stay.get("signature") or "No typed signature on file"),
        ("Resident", stay.get("student_name", "-")),
        ("Check-in Date", stay.get("check_in", "-")),
        ("Expected Check-out", stay.get("expected_check_out", "-") or "As per notice period"),
        ("Monthly Rent", _money(stay.get("rent_amount", 0))),
        *([("Advance rent", _money(stay["advance"]))] if stay.get("advance") else []),
        ("Security Deposit", _money(stay.get("deposit_amount", 0))),
        ("Agreement Status", stay.get("status", "active").replace("_", " ").title()),
        ("Owner", owner_name),
    ]
    for label, value in lines:
        y = _kv(c, y, label, str(value))
    y -= 6 * mm
    c.setFillColor(NAVY)
    c.setFont("Helvetica", 9)
    terms = [
        "1. The resident agrees to pay monthly rent by the 25th of every month.",
        "2. A notice period of 30 days applies before check-out unless waived by the owner.",
        "3. House rules, timings and visitor policy of the property apply at all times.",
        "4. The security deposit is refundable after adjusting dues and damages, if any.",
        "5. This digitally generated agreement is valid as per the platform's records.",
    ]
    c.drawString(18 * mm, y, "Key Terms")
    y -= 6 * mm
    c.setFillColor(MUTED)
    for t in terms:
        c.drawString(18 * mm, y, t)
        y -= 5.5 * mm
    _footer(c)
    c.showPage()
    c.save()
    return buf.getvalue()


def receipt_pdf(pay: dict) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    t = pay.get("template") or {}
    y = _header(c, "Payment Receipt", f"Receipt for {pay.get('student_name', 'Resident')}", t)
    method = (pay.get("method") or "online").replace("_", " ").title()
    lines = [
        ("Receipt ID", pay.get("id", "-")[:18]),
        *([("Period", pay["period"])] if pay.get("period") else []),
        ("Description", pay.get("description", "-")),
        ("Category", (pay.get("type") or "-").title()),
        ("Property", pay.get("property_name", "-")),
        ("Amount Paid", _money(pay.get("amount", 0))),
        ("Paid On", pay.get("paid_date", "-")),
        ("Payment Method", method),
        ("Status", "PAID"),
        ("Billed To", pay.get("student_name", "-")),
    ]
    if t.get("gst"):
        lines.append(("GSTIN", t["gst"]))
    if pay.get("approved_at"):
        lines.append(("Reviewed by", pay.get("approver_name") or "Property owner"))
        lines.append(("Approved (UTC)", pay["approved_at"][:16].replace("T", " ")))
    if pay.get("approval_id"):
        lines.append(("Approval ID", pay["approval_id"]))
    if pay.get("signature"):
        lines.append(("Cash confirmed by", pay["signature"]))
    if t.get("footer"):
        lines.append(("Note", t["footer"]))
    for label, value in lines:
        if label == "Payment Method" and not t.get("method", True):
            continue
        if label == "Category" and not t.get("category", True):
            continue
        y = _kv(c, y, label, str(value))
    _footer(c)
    c.showPage()
    c.save()
    return buf.getvalue()
