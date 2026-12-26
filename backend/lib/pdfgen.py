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


def _receipt_lines(value, font, size, width):
    """Wrap label values, including unbroken payment references, without truncation."""
    from reportlab.pdfbase.pdfmetrics import stringWidth

    text = " ".join(str(value or "-").replace("₹", "INR ").split())
    lines = []
    line = ""
    for word in text.split():
        if line and stringWidth(line + " " + word, font, size) > width:
            lines.append(line)
            line = ""
        for char in ((" " if line else "") + word):
            if stringWidth(line + char, font, size) > width:
                lines.append(line)
                line = ""
            line += char
    return lines + [line]


def _receipt_amount(amount):
    whole, fraction = f"{float(amount or 0):.2f}".split(".")
    parts = [whole[-3:]]
    for end in range(len(whole) - 3, 0, -2):
        parts.append(whole[max(0, end - 2):end])
    return "INR " + ",".join(reversed(parts)) + "." + fraction


def receipt_pdf(pay: dict) -> bytes:
    """Render a portrait receipt on a page sized to the actual rows and branding."""
    import base64
    from reportlab.lib.utils import ImageReader

    t = pay.get("template") or {}
    width, pad = 318, 20
    right = width - pad
    ink, muted = colors.HexColor("#142B45"), colors.HexColor("#53657B")
    accent = colors.HexColor(t.get("color") or "#1765C0")
    regular, bold = "Helvetica", "Helvetica-Bold"
    logo = t.get("logo")
    name = _receipt_lines(t.get("brand") or "Residential Nexus", bold, 15,
                          width - 2 * pad - (44 if logo else 0))
    header = 44 + 17 * len(name)
    method = pay.get("method") or "online"
    fields = [
        ("Billed to", pay.get("student_name")),
        ("Property", pay.get("property_name")),
        ("Description", pay.get("description")),
    ]
    if t.get("category", True):
        fields.append(("Category", (pay.get("type") or "-").title()))
    if pay.get("period") or pay.get("rent_month"):
        fields.append(("Period", pay.get("period") or pay["rent_month"]))
    if t.get("method", True):
        fields.append(("Payment method", {"upi": "UPI", "qr": "QR transfer", "bank": "Bank transfer"}
                       .get(method, method.replace("_", " ").title())))
    fields.extend([("Paid on", pay.get("paid_date")), ("Receipt ID", pay.get("id"))])
    if t.get("gst"):
        fields.append(("GSTIN", t["gst"]))
    if pay.get("approved_at"):
        fields.extend([
            ("Reviewed by", pay.get("approver_name") or "Property owner"),
            ("Approved (UTC)", pay["approved_at"][:16].replace("T", " ")),
        ])
    if pay.get("approval_id"):
        fields.append(("Approval ID", pay["approval_id"]))
    if pay.get("signature"):
        fields.append(("Cash confirmed by", pay["signature"]))

    rows = []
    for label, value in fields:
        size = 8.4 if label.endswith(" ID") else 10
        rows.append((label, size, _receipt_lines(value, regular, size, right - 112)))
    note = _receipt_lines(t["footer"], regular, 9, width - 2 * pad) if t.get("footer") else []
    # Let the rows breathe when the owner hides optional fields, keeping a portrait format.
    body_height = sum(12 * len(lines) for _, _, lines in rows)
    content_height = header + 82 + body_height + 17 + (12 * len(note) + 9 if note else 0)
    spacing = max(12, (width * 1.08 - content_height) / len(rows))
    height = content_height + spacing * len(rows)

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(width, height))
    c.setTitle("Payment receipt - " + str(pay.get("id", "")))
    c.setAuthor("Residential Nexus")
    c.setFillColor(accent)
    c.rect(0, height - 5, width, 5, stroke=0, fill=1)
    if logo:
        c.drawImage(ImageReader(io.BytesIO(base64.b64decode(logo))), pad, height - 51,
                    34, 34, preserveAspectRatio=True, mask="auto")
    x = pad + (44 if logo else 0)
    c.setFillColor(ink)
    c.setFont(bold, 15)
    y = height - 30
    for line in name:
        c.drawString(x, y, line)
        y -= 17
    c.setFont(regular, 10)
    c.setFillColor(muted)
    preview = pay.get("id") == "PREVIEW"
    c.drawString(x, y, "Payment receipt" + ("  /  Preview" if preview else ""))

    y = height - header
    c.setFillColor(colors.linearlyInterpolatedColor(colors.white, accent, 0, 1, 0.065))
    c.roundRect(pad, y - 61, width - 2 * pad, 61, 6, stroke=0, fill=1)
    c.setFillColor(muted)
    c.setFont(regular, 9)
    c.drawString(pad + 12, y - 19, "Amount paid")
    c.setFillColor(ink)
    c.setFont(bold, 20)
    c.drawString(pad + 12, y - 43, _receipt_amount(pay.get("amount")))
    c.setFillColor(colors.HexColor("#D9F4E8"))
    c.roundRect(right - 58, y - 40, 46, 19, 8, stroke=0, fill=1)
    c.setFillColor(colors.HexColor("#096445"))
    c.setFont(bold, 9)
    c.drawCentredString(right - 35, y - 33.5, "PAID")
    y -= 82
    c.setStrokeColor(colors.HexColor("#E2E8F0"))
    c.setLineWidth(0.5)
    for label, size, lines in rows:
        c.setFont(regular, 9)
        c.setFillColor(muted)
        c.drawString(pad, y, label)
        c.setFillColor(ink)
        c.setFont(regular, size)
        for line in lines:
            c.drawRightString(right, y, line)
            y -= 12
        rule_y = y + 3 - (spacing - 12) / 2
        c.line(pad, rule_y, right, rule_y)
        y -= spacing

    c.setFont(regular, 9)
    c.setFillColor(ink)
    for line in note:
        c.drawString(pad, y, line)
        y -= 12
    c.setFont(regular, 8)
    c.setFillColor(muted)
    c.drawCentredString(width / 2, 16, "Residential Nexus  /  Payment record")
    c.showPage()
    c.save()
    return buf.getvalue()
