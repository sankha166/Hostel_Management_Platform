"""PDF generation for agreements and payment receipts."""

import io

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas
from lib.receipts import receipt_pdf as receipt_pdf, wrap_lines as _receipt_lines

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
        ("Original monthly rent", _money(stay.get("original_rent",stay.get("rent_amount", 0)))),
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
    if stay.get("house_rules"):
        y -= 3 * mm
        for text in ["House rules at booking", *stay["house_rules"]]:
            for line in _receipt_lines(text, "Helvetica", 9, 170 * mm):
                if y < 23 * mm:
                    _footer(c)
                    c.showPage()
                    y = _header(c, "House rules", stay.get("property_name", ""))
                c.setFont("Helvetica", 9)
                c.setFillColor(NAVY)
                c.drawString(18 * mm, y, line)
                y -= 5 * mm
    _footer(c)
    c.showPage()
    c.save()
    return buf.getvalue()


