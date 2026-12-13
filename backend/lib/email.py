"""Emergent managed email (Resend proxy) + server-side templates.

Recipients always come from DB records, bodies from the fixed templates below (no
caller-supplied markup). Sends are best-effort: failures are logged, never raised,
because they run in the background after a payment or from the cron sweep."""

import base64
import ipaddress
import logging
import os
import re
from html import escape
from html.parser import HTMLParser
from urllib.parse import urlparse

import httpx

from lib.db import db
from lib.util import now_iso

logger = logging.getLogger(__name__)

EMAIL_BASE_URL = "https://integrations.emergentagent.com"  # constant by design


def _brand() -> str:
    return os.environ.get("EMAIL_FROM_NAME", "Residential Nexus")


def app_url(path: str = "") -> str:
    return os.environ.get("APP_URL", "").rstrip("/") + path


# ---- guardrail gate (copied from the playbook; never bypass) -----------------
_SHORTENERS = ("bit.ly", "tinyurl.com", "t.co", "is.gd", "cutt.ly", "goo.gl", "rebrand.ly")
_CRED_ASK = ("reply with your password", "reply with the code", "send your password", "cvv",
             "send us your password", "enter your password below", "confirm your card number",
             "your full card number", "seed phrase", "recovery phrase", "verify your card",
             "social security number", "confirm your bank details")
_HOSTISH = re.compile(r"\b(?:https?://)?((?:[a-z0-9-]+\.)+[a-z]{2,})", re.I)


def _host_ok(host: str) -> bool:
    if not host or "xn--" in host:
        return False
    try:
        ipaddress.ip_address(host)
        return False
    except ValueError:
        pass
    return not any(host == s or host.endswith("." + s) for s in _SHORTENERS)


def _same_site(shown: str, real: str) -> bool:
    return shown == real or real.endswith("." + shown) or shown.endswith("." + real)


class _EmailScan(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags, self.urls, self.anchors = set(), [], []
        self._href, self._text = None, []

    def handle_starttag(self, tag, attrs):
        self.tags.add(tag.lower())
        self.urls += [v for k, v in attrs if k.lower() in ("href", "src") and v]
        if tag.lower() == "a":
            self._href = dict((k.lower(), v) for k, v in attrs).get("href")
            self._text = []

    def handle_data(self, data):
        if self._href is not None:
            self._text.append(data)

    def handle_endtag(self, tag):
        if tag.lower() == "a" and self._href is not None:
            self.anchors.append((self._href, "".join(self._text)))
            self._href, self._text = None, []


def _assert_safe_email(subject: str, html: str) -> None:
    scan = _EmailScan()
    scan.feed(html)
    if scan.tags & {"form", "input", "textarea", "select"}:
        raise ValueError("No forms or input fields in email (G2)")
    body = f"{subject}\n{html}".lower()
    for p in _CRED_ASK:
        if p in body:
            raise ValueError(f"Email asks the recipient for credentials: {p!r} (G2)")
    for url in scan.urls:
        low = url.strip().lower()
        if low.startswith(("mailto:", "tel:", "cid:", "#")):
            continue
        if not low.startswith("https://"):
            raise ValueError(f"Email links/assets must be absolute https: {url!r} (G3)")
        host = urlparse(low).hostname or ""
        if not _host_ok(host) or urlparse(low).username is not None:
            raise ValueError(f"Shortened, numeric-host or credential-bearing URL: {url!r} (G3)")
    for href, text in scan.anchors:
        real = urlparse(href.strip().lower()).hostname or ""
        if not real:
            continue
        for m in _HOSTISH.finditer(text):
            if not _same_site(m.group(1).lower(), real):
                raise ValueError(f"Anchor text {m.group(1)!r} != real link host {real!r} (G3)")


async def send_email(*, to: str, subject: str, html: str,
                     attachments: list[tuple[str, bytes]] | None = None) -> str | None:
    """Returns the provider id, or None if the send failed (logged)."""
    _assert_safe_email(subject, html)
    payload: dict = {"to": [to], "subject": subject, "html": html, "from_name": _brand()}
    if os.environ.get("EMAIL_REPLY_TO"):
        payload["contact_email"] = os.environ["EMAIL_REPLY_TO"]
    if attachments:
        payload["attachments"] = [{"filename": n, "content": base64.b64encode(b).decode()} for n, b in attachments]
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(f"{EMAIL_BASE_URL}/api/v1/email/send",
                                     headers={"X-Email-Key": os.environ["EMERGENT_EMAIL_KEY"]}, json=payload)
        resp.raise_for_status()
        return resp.json().get("id")
    except httpx.HTTPStatusError as e:
        try:
            code = e.response.json().get("code", "")
        except ValueError:
            code = ""
        if code in ("insufficient_credits", "integration_disabled", "daily_limit_reached"):
            logger.warning("Email paused: %s (%s)", code, e.response.status_code)
        else:
            logger.error("Email send failed: %s %s", e.response.status_code, e.response.text[:200])
    except Exception as e:  # noqa: BLE001 — background send, never crash the caller
        logger.error("Email send error: %s", e)
    return None


async def send_once(key: str, kind: str, to: str, subject: str, html: str,
                    attachments: list[tuple[str, bytes]] | None = None) -> bool:
    """Idempotent send: claims `key` in email_log first; a duplicate key is skipped."""
    if not to:
        return False
    res = await db.email_log.update_one({"key": key}, {"$setOnInsert": {
        "key": key, "kind": kind, "to": to, "status": "sending", "created_at": now_iso()}}, upsert=True)
    if res.upserted_id is None:
        # Re-claim only a previously failed send (atomic); sent / in-flight are skipped.
        again = await db.email_log.update_one({"key": key, "status": "failed"}, {"$set": {"status": "sending"}})
        if again.modified_count == 0:
            return False
    eid = await send_email(to=to, subject=subject, html=html, attachments=attachments)
    status = {"status": "sent", "email_id": eid, "sent_at": now_iso()} if eid else {"status": "failed"}
    await db.email_log.update_one({"key": key}, {"$set": status})
    return bool(eid)


# ---- templates -----------------------------------------------------------------

def _money(v: float) -> str:
    return f"Rs. {v:,.0f}"


def _wrap(heading: str, body_html: str, cta_label: str, cta_path: str) -> str:
    brand = escape(_brand())
    link = app_url(cta_path)
    cta = (f'<p style="margin:24px 0"><a href="{escape(link)}" style="background:#7C3AED;color:#ffffff;'
           f'padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold">{escape(cta_label)}</a></p>'
           if link.startswith("https://") else "")
    return (
        '<table role="presentation" width="100%" style="background:#F5F3FF;padding:24px 0"><tr><td align="center">'
        '<table role="presentation" width="560" style="background:#ffffff;border-radius:16px;font-family:Arial,sans-serif;color:#1E1B4B">'
        f'<tr><td style="background:#7C3AED;color:#ffffff;padding:18px 24px;border-radius:16px 16px 0 0;font-size:18px;font-weight:bold">{brand}</td></tr>'
        f'<tr><td style="padding:24px"><h2 style="margin:0 0 12px;font-size:20px">{escape(heading)}</h2>{body_html}{cta}'
        f'<p style="font-size:12px;color:#6B7280;margin-top:24px">Sent by {brand}. We never ask for your password or card details by email.</p>'
        '</td></tr></table></td></tr></table>'
    )


REMINDER_COPY = {
    "before": ("Your rent is due in 3 days", "is due on"),
    "due": ("Your rent is due today", "is due today,"),
    "overdue": ("Your rent is 3 days overdue", "was due on"),
}


def rent_reminder_email(stage: str, pay: dict, name: str) -> tuple[str, str]:
    subject_core, phrase = REMINDER_COPY[stage]
    subject = f"{subject_core} — {pay.get('property_name') or 'your hostel'}"
    body = (f'<p>Hi {escape(name)},</p>'
            f'<p>Your rent of <strong>{_money(pay["amount"])}</strong> for {escape(pay.get("rent_month") or "this month")} '
            f'at {escape(pay.get("property_name", ""))} {phrase} <strong>{escape(pay["due_date"])}</strong>.</p>'
            '<p>You can pay securely from the Rent Payment tab of My Stay.</p>')
    return subject, _wrap(subject_core, body, "Pay rent", "/student/stay")


def receipt_email(pay: dict, name: str) -> tuple[str, str]:
    subject = f"Payment receipt — {_money(pay['amount'])} received"
    body = (f'<p>Hi {escape(name)},</p>'
            f'<p>We received your payment of <strong>{_money(pay["amount"])}</strong> for '
            f'{escape(pay.get("description") or pay.get("type", "rent"))} at {escape(pay.get("property_name", ""))} '
            f'on {escape(pay.get("paid_date") or "")}.</p>'
            '<p>Your receipt is attached as a PDF. You can also download it any time from My Stay.</p>')
    return subject, _wrap("Payment received — thank you!", body, "View my payments", "/student/stay")
