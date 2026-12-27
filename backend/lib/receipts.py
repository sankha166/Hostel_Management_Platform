"""Single-page portrait receipts. All fields are sourced from the paid record."""
import base64
import io
import os
import re
from datetime import datetime, timezone
from urllib.parse import quote, urlsplit
from zoneinfo import ZoneInfo

from reportlab.graphics import renderPDF
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.lib.colors import Color, HexColor, white
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas

INK = HexColor("#0B2447")
MUTED = HexColor("#455B77")
LINE = HexColor("#D9E5F2")
EMERALD = HexColor("#047857")
MINT = HexColor("#E7F9F1")
MINT_ICON = HexColor("#C7F1DE")
REGULAR, BOLD = "Helvetica", "Helvetica-Bold"
WIDTH, PAD, COLUMN = 520, 18, 236


def payment_method(pay):
    method = pay.get("method")
    return {"upi": "UPI", "qr": "QR transfer", "bank": "Bank transfer",
            "cash": "Cash", "wallet": "Wallet", "stripe": "Stripe checkout",
            "demo": "Demo checkout"}.get(method, "Online")


def payment_stamp(pay):
    for key in ("paid_at", "approved_at", "cash_answered"):
        if not pay.get(key) or (key == "cash_answered" and pay.get("method") != "cash"):
            continue
        try:
            stamp = datetime.fromisoformat(pay[key])
            if stamp.tzinfo is None:
                stamp = stamp.replace(tzinfo=timezone.utc)
            stamp = stamp.astimezone(ZoneInfo("Asia/Kolkata"))
            return stamp.date().isoformat(), stamp.strftime("%I:%M %p IST")
        except (TypeError, ValueError):
            continue
    return pay.get("paid_date"), None


def receipt_link(pid):
    # Use the deployment's canonical frontend, never a checkout-supplied origin.
    base = os.getenv("APP_URL", "").strip().rstrip("/")
    try:
        url = urlsplit(base)
        if (not url.hostname or url.username or url.password or url.query or url.fragment
                or len(base) > 250 or url.scheme not in ("http", "https")):
            return None
        if url.scheme == "http" and url.hostname not in ("localhost", "127.0.0.1"):
            return None
        return base + "/receipts/" + quote(str(pid), safe="")
    except ValueError:
        return None


def wrap_lines(value, font, size, width):
    """Wrap label values, including unbroken payment references, without truncation."""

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



def _mix(a, b, ratio):
    return Color(*(x + (y - x) * ratio for x, y in zip(a.rgb(), b.rgb())))


def _fit(text, maximum, size, minimum=7):
    return max(minimum, min(size, size * maximum / max(1, stringWidth(text, BOLD, size))))


def _icon(c, kind, x, center, color):
    """Small vector marks remain sharp on a printed copy."""
    c.saveState()
    c.translate(x, center)
    c.setStrokeColor(color)
    c.setLineWidth(1.55)
    c.setLineCap(1)
    c.setLineJoin(1)
    if kind == "person":
        c.circle(0, 4, 3)
        c.bezier(-6, -6, -6, 1, 6, 1, 6, -6)
        c.line(-6, -6, 6, -6)
    elif kind == "card":
        c.roundRect(-8, -6, 16, 12, 2)
        c.line(-8, 2, 8, 2)
        c.line(-5, -3, -2, -3)
    elif kind == "bank":
        c.line(-8, 3, 0, 8)
        c.line(0, 8, 8, 3)
        c.line(-8, 3, 8, 3)
        c.line(-8, -7, 8, -7)
        for i in (-5, 0, 5):
            c.line(i, 0, i, -4)
    elif kind == "house":
        c.line(-10, 0, 0, 9)
        c.line(0, 9, 10, 0)
        c.line(-7, 2, -7, -8)
        c.line(7, 2, 7, -8)
        c.line(-7, -8, 7, -8)
        c.rect(-2, -8, 4, 6)
    elif kind == "document":
        c.roundRect(-7, -9, 14, 18, 2)
        for y in (4, 0, -4):
            c.line(-3.5, y, 3.5 if y >= 0 else 1, y)
    else:
        if kind == "shield":
            path = c.beginPath()
            path.moveTo(0, 11)
            path.lineTo(10, 7)
            path.curveTo(10, -3, 9, -8, 0, -12)
            path.curveTo(-9, -8, -10, -3, -10, 7)
            path.close()
            c.drawPath(path)
        c.setLineWidth(2.1)
        c.line(-4, 0, -1, -3)
        c.line(-1, -3, 5, 4)
    c.restoreState()


def _masthead(c, height, name, logo, accent, subtitle):
    """Perspective hostel facade with a wave foreground in the host's colour."""
    c.saveState()
    c.translate(0, height - 130)
    clip = c.beginPath()
    clip.rect(0, 0, WIDTH, 130)
    c.clipPath(clip, stroke=0)
    navy = _mix(INK, accent, .24)
    c.linearGradient(0, 15, WIDTH, 140, (navy, _mix(navy, accent, .63), accent))
    # Sloping balcony lines meet at the front corner.
    for x, y, scale in [(319, 76, .67), (378, 119, 1)]:
        c.saveState()
        c.translate(x, y)
        c.scale(scale, scale)
        for side, width, slope, wall in [
            (1, 109, .39, "#A2C2E1"), (-1, 71, .51, "#557CA8")
        ]:
            c.saveState()
            c.transform(side, -slope, 0, 1, 0, 0)
            c.setFillColor(HexColor(wall))
            c.rect(0, -132, width, 132, fill=1, stroke=0)
            for floor in range(4):
                top = -floor * 29
                c.setFillColor(HexColor("#EFF7FF" if side == 1 else "#A3C9E9"))
                c.rect(0, top - 4, width, 4, fill=1, stroke=0)
                for column in range(4 if side == 1 else 3):
                    left = 6 + column * (26 if side == 1 else 22)
                    c.setFillColor(HexColor("#183B64"))
                    c.rect(left, top - 26, 16, 21, stroke=0, fill=1)
                    c.setFillColor(HexColor("#FFDE9D" if (column + floor) % 3 == 1 else "#4A82B6"))
                    for pane in (1, 8):
                        c.rect(left + pane, top - 24, 6, 17, stroke=0, fill=1)
                c.setFillColor(HexColor("#244A73"))
                c.rect(0, top - 29, width, 4, fill=1, stroke=0)
                c.setStrokeColor(HexColor("#DCEAF4"))
                c.setLineWidth(.9)
                c.line(0, top - 17, width, top - 17)
                for i in range(0, width, 10):
                    c.line(i, top - 17, i, top - 25)
            c.restoreState()
        c.restoreState()
    for offset, fill in [(0, _mix(accent, white, .35)), (-4, accent), (-17, navy)]:
        path = c.beginPath()
        path.moveTo(0, 12)
        path.curveTo(175, -10, 265, 81 + offset, 387, 49 + offset)
        path.curveTo(446, 33 + offset, 488, 24 + offset, WIDTH, 65 + offset)
        path.lineTo(WIDTH, 0)
        path.lineTo(0, 0)
        path.close()
        c.setFillColor(fill)
        c.drawPath(path, stroke=0, fill=1)
    c.setFillColor(white)
    c.roundRect(0, -24, WIDTH, 44, 22, stroke=0, fill=1)
    if logo:
        try:
            image = ImageReader(io.BytesIO(base64.b64decode(logo, validate=True)))
            c.roundRect(21, 80, 34, 34, 7, fill=1, stroke=0)
            c.drawImage(image, 23, 82, 30, 30, preserveAspectRatio=True, mask="auto")
        except (ValueError, OSError):
            _icon(c, "house", 38, 97, navy)
    else:
        _icon(c, "house", 38, 97, white)
    c.setFont(BOLD, _fit(name, 232, 16, 8))
    c.drawString(63, 98, name)
    c.setFont(REGULAR, 9)
    c.drawString(63, 84, "Hostel Platform" if name == "Residential Nexus" else "Powered by Residential Nexus")
    c.setFillColor(_mix(navy, accent, .73))
    c.roundRect(21, 36, 34, 34, 9, fill=1, stroke=0)
    _icon(c, "document", 38, 53, white)
    c.setFillColor(white)
    c.setFont(BOLD, 22)
    c.drawString(63, 54, "Payment Receipt")
    c.setFont(REGULAR, 10)
    c.drawString(64, 39, subtitle)
    c.restoreState()


def _rows(values):
    result = []
    for label, value in values:
        if value is None or not str(value).strip():
            continue
        text = str(value)
        # Long IDs use a full row to stay selectable and easy to copy.
        stacked = stringWidth(text, BOLD, 9) > 126
        width = COLUMN - 24 if stacked else 126
        size = _fit(text, width, 9.4) if "ID" in label or "Reference" in label else 9.4
        lines = wrap_lines(text, BOLD, size, width)
        result.append((label, lines, stacked, size, 24 + 12 * (len(lines) - 1 + int(stacked))))
    return result


def _panel_height(rows):
    return 40 + sum(row[-1] for row in rows) if rows else 0


def _panel(c, x, y, title, icon, rows, height, accent):
    if not rows:
        return
    c.setFillColor(white)
    c.setStrokeColor(LINE)
    c.setLineWidth(.7)
    c.roundRect(x, y - height, COLUMN, height, 10, stroke=1, fill=1)
    c.setFillColor(_mix(white, accent, .09))
    c.roundRect(x + .5, y - 34, COLUMN - 1, 33.5, 10, fill=1, stroke=0)
    c.rect(x + .5, y - 34, COLUMN - 1, 10, fill=1, stroke=0)
    c.setFillColor(accent)
    c.roundRect(x + 9, y - 28, 22, 22, 6, fill=1, stroke=0)
    _icon(c, icon, x + 20, y - 17, white)
    c.setFillColor(INK)
    c.setFont(BOLD, 11.7)
    c.drawString(x + 39, y - 21, title)
    extra = (height - _panel_height(rows)) / len(rows)
    y -= 37
    for i, (label, lines, stacked, size, h) in enumerate(rows):
        if i:
            c.line(x + 12, y, x + COLUMN - 12, y)
        top = y - 15 - extra / 2
        c.setFont(REGULAR, 9.4)
        c.setFillColor(MUTED)
        c.drawString(x + 12, top, label)
        c.setFont(BOLD, size)
        c.setFillColor(INK)
        for j, line in enumerate(lines):
            if stacked:
                c.drawString(x + 12, top - 12 * (j + 1), line)
            else:
                c.drawRightString(x + COLUMN - 12, top, line)
        y -= h + extra


def _details(pay, template):
    room, bed = pay.get("room_number"), pay.get("bed")
    allocation = str(room) if room else ""
    if bed is not None and bed != "":
        allocation = (allocation + "  /  " if allocation else "") + f"Bed {bed}"
    tenant = _rows([
        ("Tenant name", pay.get("student_name")),
        ("Tenant ID", pay.get("student_id")),
        ("Room / bed", allocation),
        ("Property", pay.get("property_name")),
        ("Description", pay.get("description")),
        ("Category", (pay.get("type") or "").title() if template.get("category", True) else None),
        ("Period", pay.get("period") or pay.get("rent_month")),
    ])
    day, time = payment_stamp(pay)
    method = template.get("method", True)
    payment = _rows([
        ("Paid on", day), ("Time", time), ("Receipt ID", pay["id"]),
        ("Paid by", pay.get("student_name")),
        ("Payment method", payment_method(pay) if method else None),
        ("Reference", pay.get("transaction_id") if method else None),
    ])
    account = pay.get("receipt_account") or {}
    transfer = []
    if method and pay.get("method") in ("bank", "upi", "qr"):
        # A free-form display name can itself contain the account number.
        label = re.sub(r"(?:\d[ -]?){6,}", lambda m: "****" + re.sub(r"\D", "", m[0])[-4:],
                       pay.get("account_label") or "")
        transfer.extend([
            ("Account", label), ("Beneficiary", account.get("holder")),
            ("Bank account", "Ending " + account["ending"][-4:] if account.get("ending") else None),
            ("IFSC", account.get("ifsc")), ("UPI ID", account.get("upi")),
        ])
    transfer.extend([
        ("GSTIN", template.get("gst")),
        ("Reviewed by", pay.get("approver_name") if pay.get("approved_at") else None),
        ("Approval ID", pay.get("approval_id")),
        ("Cash confirmed by", pay.get("signature") if pay.get("method") == "cash" else None),
    ])
    return tenant, payment, _rows(transfer)


def _verification(c, y, pay, accent, preview, demo):
    link = None if preview else receipt_link(pay["id"])
    c.setFillColor(_mix(white, accent, .075))
    c.roundRect(PAD, y - 98, WIDTH - 2 * PAD, 98, 12, fill=1, stroke=0)
    confirmed = not (preview or demo)
    c.setFillColor(MINT_ICON if confirmed else _mix(white, accent, .16))
    c.roundRect(31, y - 68, 38, 38, 10, fill=1, stroke=0)
    _icon(c, "shield" if confirmed else "document", 50, y - 49, EMERALD if confirmed else accent)
    c.setFillColor(INK)
    c.setFont(BOLD, 13)
    c.drawString(82, y - 35, "Receipt verification" if not preview else "Receipt preview")
    if preview:
        message = "This sample QR identifies a preview. Issued receipts use the actual payment reference."
    elif demo:
        message = "Demo payment only. No money was transferred."
    elif link:
        message = "Scan the QR code and sign in to compare this receipt with the confirmed payment in Residential Nexus."
    else:
        message = "Scan for the receipt ID. Match this ID and the amount with the payment in your account."
    c.setFillColor(MUTED)
    c.setFont(REGULAR, 10)
    for i, line in enumerate(wrap_lines(message, REGULAR, 10, 277)):
        c.drawString(82, y - 51 - 13 * i, line)
    content = "Residential Nexus | Receipt preview | No payment made" if preview else (
        link or "Residential Nexus | Receipt ID " + str(pay["id"])
    )
    code = QrCodeWidget(content, barWidth=84, barHeight=84, barLevel="M", barBorder=4)
    qr = Drawing(84, 84)
    qr.add(code)
    c.setFillColor(white)
    c.roundRect(405, y - 91, 84, 84, 6, fill=1, stroke=0)
    renderPDF.draw(qr, c, 405, y - 91)


def receipt_pdf(pay: dict) -> bytes:
    template = pay.get("template") or {}
    preview = pay.get("id") == "PREVIEW"
    demo = pay.get("method") == "demo"
    accent = HexColor(template.get("color") or "#1765C0")
    if sum(a * b for a, b in zip(accent.rgb(), (.21, .72, .07))) > .57:
        accent = _mix(accent, INK, .49)
    left, right, transfer = _details(pay, template)
    right_height = _panel_height(right) + (_panel_height(transfer) + 10 if transfer else 0)
    body = max(172, _panel_height(left), right_height)
    note = wrap_lines(template.get("footer") or "Thank you for staying with Residential Nexus.",
                      BOLD, 10, WIDTH - 54)
    height = 211 + body + 12 + 98 + 43 + 12 * len(note)
    out = io.BytesIO()
    scale = .66
    c = canvas.Canvas(out, pagesize=(WIDTH * scale, height * scale))
    c.setTitle("Payment receipt - " + str(pay["id"]))
    c.setAuthor("Residential Nexus")
    c.scale(scale, scale)
    caption = "Preview  /  No payment made" if preview else "Test payment" if demo else "Confirmed payment record"
    _masthead(c, height, template.get("brand") or "Residential Nexus", template.get("logo"), accent, caption)
    top = height - 123
    # Show the mint styling in the owner's preview, but reserve the paid check for issued receipts.
    c.setFillColor(_mix(white, accent, .10) if demo else MINT)
    c.roundRect(PAD, top - 75, WIDTH - 2 * PAD, 75, 13, fill=1, stroke=0)
    c.setFillColor(_mix(white, accent, .20) if demo else MINT_ICON)
    c.roundRect(32, top - 59, 44, 44, 11, fill=1, stroke=0)
    c.setStrokeColor(accent if demo else EMERALD)
    c.setLineWidth(1.5)
    for shift in (6, 0, -6):
        c.ellipse(44, top - 41 + shift, 64, top - 34 + shift)
    for x in (44, 64):
        c.line(x, top - 31.5, x, top - 43.5)
    c.setFillColor(MUTED if demo else EMERALD)
    c.setFont(BOLD, 9.8)
    c.drawString(92, top - 26, "SAMPLE AMOUNT" if preview else "DEMO AMOUNT" if demo else "AMOUNT PAID")
    c.setFillColor(INK)
    amount = _receipt_amount(pay.get("amount"))
    c.setFont(BOLD, _fit(amount, 280, 29))
    c.drawString(91, top - 56, amount)
    c.setFillColor(accent if preview or demo else EMERALD)
    c.roundRect(388, top - 54, 98, 33, 16, fill=1, stroke=0)
    c.setFont(BOLD, 13)
    c.setFillColor(white)
    if preview or demo:
        c.drawCentredString(437, top - 42, "PREVIEW" if preview else "DEMO")
    else:
        _icon(c, "check", 416, top - 37, white)
        c.drawString(431, top - 42, "PAID")

    y = height - 211
    _panel(c, PAD, y, "Tenant & property", "person", left, body, accent)
    right_x = WIDTH - PAD - COLUMN
    payment_height = body - (10 + _panel_height(transfer) if transfer else 0)
    _panel(c, right_x, y, "Payment details", "card", right, payment_height, accent)
    title = "Account & transfer" if template.get("method", True) and pay.get("method") in ("upi", "qr", "bank") else "Confirmation details"
    _panel(c, right_x, y - payment_height - 10, title, "bank", transfer, _panel_height(transfer), accent)
    _verification(c, y - body - 12, pay, accent, preview, demo)
    c.setFillColor(INK)
    c.setFont(BOLD, 10)
    for i, text in enumerate(reversed(note)):
        c.drawCentredString(WIDTH / 2, 31 + i * 12, text)
    c.setFillColor(MUTED)
    c.setFont(REGULAR, 8.6)
    c.drawCentredString(WIDTH / 2, 15, "Preview only" if preview else "System-generated receipt  |  Residential Nexus")
    c.showPage()
    c.save()
    return out.getvalue()
