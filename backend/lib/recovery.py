"""Email recovery for local accounts. Only code digests are stored in PostgreSQL."""

import hashlib
import hmac
import logging
import os
import secrets
import smtplib
from email.message import EmailMessage

import httpx
from starlette.concurrency import run_in_threadpool

from lib.db import db
from lib.email import _assert_safe_email, _brand, _wrap, send_email
from lib.passwords import hash_password

logger = logging.getLogger(__name__)
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def _local_inbox() -> bool:
    return (os.getenv("APP_ENV") == "development" and os.getenv("RESET_MAILPIT") == "true"
            and not os.getenv("RENDER"))


def mail_ready() -> bool:
    api_key = os.getenv("RESET_BREVO_API_KEY", "").strip() or os.getenv("RESEND_API_KEY", "").strip()
    return _local_inbox() or bool(api_key and os.getenv("EMAIL_FROM_ADDRESS", "").strip())


def _preview(to: str, subject: str, html: str) -> None:
    message = EmailMessage()
    message["Subject"], message["To"], message["From"] = subject, to, "noreply@localhost"
    message.set_content(html, subtype="html")
    with smtplib.SMTP("127.0.0.1", 1025, timeout=5) as smtp:
        smtp.send_message(message)


async def _send(to: str, subject: str, html: str) -> bool:
    if _local_inbox():
        try:
            await run_in_threadpool(_preview, to, subject, html)
            return True
        except (OSError, ValueError):
            logger.warning("Local recovery inbox unavailable")
            return False
    key = os.getenv("RESET_BREVO_API_KEY", "").strip()
    if not key:
        return bool(await send_email(to=to, subject=subject, html=html))

    # Explicit reset-only provider. Do not pass receipts or retry a secret
    # through a different mail provider if this request fails.
    try:
        _assert_safe_email(subject, html)
        payload = {
            "sender": {"name": _brand(), "email": os.environ["EMAIL_FROM_ADDRESS"].strip()},
            "to": [{"email": to}], "subject": subject, "htmlContent": html,
        }
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.post("https://api.brevo.com/v3/smtp/email",
                                         headers={"api-key": key}, json=payload)
        response.raise_for_status()
        return bool(response.json().get("messageId"))
    except (httpx.HTTPError, ValueError, KeyError, AttributeError) as exc:
        logger.warning("Recovery email failed (%s)", type(exc).__name__)
        return False


def _digest(email: str, code: str) -> str:
    return hashlib.sha256(f"{email}:{code}".encode()).hexdigest()


async def deliver_code(email: str) -> None:
    code = "".join(secrets.choice(ALPHABET) for _ in range(12))
    digest = _digest(email, code)
    async with db.connection() as conn:
        row = await (await conn.execute("""
            INSERT INTO rn_password_resets (user_id, code_hash, expires_at)
            SELECT p.user_id, %s, NOW() + INTERVAL '10 minutes'
            FROM rn_documents u JOIN rn_passwords p ON p.user_id = u.record_key
            WHERE u.collection = 'users' AND lower(u.document->>'email') = %s
            ON CONFLICT (user_id) DO UPDATE SET code_hash = EXCLUDED.code_hash,
                expires_at = EXCLUDED.expires_at, attempts_left = 5
            RETURNING user_id
        """, (digest, email))).fetchone()
    if not row:
        return
    html = _wrap("Reset your password", (
        "<p>Enter this code on the Residential Nexus password reset page within 10 minutes.</p>"
        f'<p style="font: bold 24px monospace;letter-spacing:2px;color:#1765C0">{code}</p>'
        "<p>Keep this code private. If you didn’t request it, ignore this email. "
        "Your password has not changed.</p>"
    ), "Enter code", "/forgot-password?step=code")
    if not await _send(email, "Your Residential Nexus reset code", html):
        # A delayed failure should never remove a newer code.
        async with db.connection() as conn:
            await conn.execute("DELETE FROM rn_password_resets WHERE user_id = %s AND code_hash = %s",
                               (row[0], digest))
        logger.warning("Password reset email delivery failed")


async def replace_password(email: str, code: str, password: str, login_key: str) -> bool:
    code = code.strip().replace(" ", "").replace("-", "").upper()
    if len(code) != 12 or not all(c in ALPHABET for c in code):
        return False
    async with db.connection() as conn, conn.transaction():
        # Lock credentials before the code, in the same order as admin provisioning.
        user = await (await conn.execute("""
            SELECT p.user_id FROM rn_documents u JOIN rn_passwords p ON p.user_id = u.record_key
            WHERE u.collection = 'users' AND lower(u.document->>'email') = %s FOR UPDATE OF p
        """, (email,))).fetchone()
        if not user:
            return False
        row = await (await conn.execute("""
            SELECT code_hash FROM rn_password_resets
            WHERE user_id = %s AND expires_at > clock_timestamp() AND attempts_left > 0 FOR UPDATE
        """, user)).fetchone()
        if not row:
            return False
        if not hmac.compare_digest(row[0], _digest(email, code)):
            await conn.execute("UPDATE rn_password_resets SET attempts_left = attempts_left - 1 WHERE user_id = %s", user)
            return False
        password_hash = await run_in_threadpool(hash_password, password)
        await conn.execute("UPDATE rn_passwords SET password_hash = %s WHERE user_id = %s", (password_hash, user[0]))
        await conn.execute("DELETE FROM rn_password_resets WHERE user_id = %s", user)
        await conn.execute("DELETE FROM rn_sessions WHERE user_id = %s", user)
        await conn.execute("DELETE FROM rn_login_attempts WHERE attempt_key = %s", (login_key,))
        return True


async def send_change_notice(email: str) -> None:
    html = _wrap("Password changed", (
        "<p>Your Residential Nexus password was changed and all sessions have been signed out.</p>"
        "<p>If you didn’t make this change, secure your email account and reset your password immediately.</p>"
    ), "Sign in", "/login")
    await _send(email, "Your Residential Nexus password changed", html)
