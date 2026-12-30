"""Provider contracts run locally without external payments, email or file access."""

import base64
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import httpx
import psycopg
import pytest
from fastapi import HTTPException
from psycopg.types.json import Jsonb

from lib import email
from routers import payments


async def test_direct_receipt_email(monkeypatch):
    monkeypatch.delenv("RESEND_API_KEY", raising=False)
    monkeypatch.setenv("EMAIL_FROM_ADDRESS", "service@example.org")
    monkeypatch.setenv("EMAIL_REPLY_TO", "support@example.org")
    post = AsyncMock(return_value=httpx.Response(
        200, json={"id": "mail"}, request=httpx.Request("POST", email.SEND_URL)
    ))
    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    args = dict(to="test@example.org", subject="Receipt", html="<p>Paid</p>",
                attachments=[("receipt.pdf", b"%PDF-")])
    assert await email.send_email(**args) is None
    post.assert_not_called()
    monkeypatch.setenv("RESEND_API_KEY", "fake")
    assert await email.send_email(**args) == "mail"
    assert post.await_args.args == ("https://api.resend.com/emails",)
    payload = post.await_args.kwargs["json"]
    assert payload["from"].endswith("<service@example.org>")
    assert payload["reply_to"] == "support@example.org"
    assert base64.b64decode(payload["attachments"][0]["content"]) == b"%PDF-"


async def test_direct_checkout_and_status(monkeypatch):
    stripe = pytest.importorskip("stripe")
    monkeypatch.setenv("STRIPE_API_KEY", "fake")
    monkeypatch.setenv("APP_URL", "https://example.org/")
    txn = AsyncMock()
    session = SimpleNamespace(id="cs_test", url="https://checkout.stripe.com/test",
                              payment_status="paid", amount_total=480025, currency="inr")
    client = Mock()
    client.v1.checkout.sessions = AsyncMock()
    client.v1.checkout.sessions.create_async.return_value = session
    client.v1.checkout.sessions.retrieve_async.return_value = session
    monkeypatch.setattr(stripe, "StripeClient", lambda key: client)
    monkeypatch.setattr(payments, "db", SimpleNamespace(payment_transactions=txn))
    monkeypatch.setattr(payments, "_fulfil", AsyncMock())
    result = await payments._create_checkout(None, "wallet", 4800.25, "user", "pack", "https://example.org")
    assert result.session_id == session.id
    args = client.v1.checkout.sessions.create_async.await_args.args[0]
    assert args["line_items"][0]["price_data"]["unit_amount"] == 480025
    assert args["success_url"] == "https://example.org/payment/success?session_id={CHECKOUT_SESSION_ID}"
    txn.find_one.return_value = txn.insert_one.await_args.args[0]
    session.amount_total = 1
    await payments.payment_status(session.id)
    payments._fulfil.assert_not_awaited()
    session.amount_total = 480025
    await payments.payment_status(session.id)
    payments._fulfil.assert_awaited_once_with(session.id)


async def test_webhook_requires_signature(monkeypatch):
    stripe = pytest.importorskip("stripe")
    monkeypatch.setenv("STRIPE_API_KEY", "fake")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", "secret")
    request = SimpleNamespace(body=AsyncMock(return_value=b"{}"), headers={})
    monkeypatch.setattr(payments, "_fulfil", AsyncMock())
    with pytest.raises(HTTPException) as error:
        await payments.stripe_webhook(request)
    assert error.value.status_code == 400
    payments._fulfil.assert_not_awaited()
    session = SimpleNamespace(id="cs_test", payment_status="paid", amount_total=50000, currency="inr")
    event = SimpleNamespace(type="checkout.session.completed", data=SimpleNamespace(object=session))
    monkeypatch.setattr(stripe.Webhook, "construct_event", Mock(return_value=event))
    txn = AsyncMock()
    txn.find_one.return_value = {"session_id": session.id, "amount": 500, "currency": "inr"}
    monkeypatch.setattr(payments, "db", SimpleNamespace(payment_transactions=txn))
    await payments.stripe_webhook(request)
    payments._fulfil.assert_awaited_once_with(session.id)


@pytest.mark.skipif(not os.getenv("KYC_TEST_DATABASE_URL"), reason="Requires disposable PostgreSQL")
def test_restore_missing_media_without_overwriting(tmp_path):
    from import_media import restore

    fid = str(uuid4())
    data = b"%PDF-original"
    with psycopg.connect(os.environ["KYC_TEST_DATABASE_URL"]) as conn:
        conn.execute("CREATE TEMP TABLE rn_documents (record_key text, collection text, document jsonb)")
        conn.execute("CREATE TEMP TABLE rn_file_objects (file_id text PRIMARY KEY, content bytea, content_type text)")
        meta = {"id": fid, "content_type": "application/pdf", "size": len(data), "uploader_id": "owner"}
        conn.execute("INSERT INTO rn_documents VALUES (%s, 'files', %s)", (fid, Jsonb(meta)))
        (tmp_path / fid).write_bytes(b"invalid")
        with pytest.raises(ValueError):
            restore(conn, tmp_path, fid)
        (tmp_path / fid).write_bytes(data)
        restore(conn, tmp_path, fid)
        (tmp_path / fid).write_bytes(b"%PDF-modified")
        restore(conn, tmp_path, fid)
        assert conn.execute("SELECT content FROM rn_file_objects").fetchall() == [(data,)]
        record = conn.execute("SELECT document FROM rn_documents").fetchone()[0]
        assert record["uploader_id"] == "owner" and record["storage_backend"] == "postgres"
