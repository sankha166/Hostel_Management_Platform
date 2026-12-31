"""Password recovery through the real API and a disposable database, without sending mail."""
import os
import re
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import httpx
import psycopg
import pytest
from fastapi.testclient import TestClient

from lib import recovery

FORGOT = "/api/auth/forgot-password"
RESET = "/api/auth/reset-password"
OLD, NEW = "First-passphrase-01", "Second-passphrase-02"


@pytest.fixture
def account(monkeypatch):
    url = os.getenv("KYC_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Requires disposable PostgreSQL")
    from server import app
    monkeypatch.setenv("RESEND_API_KEY", "test-only")
    monkeypatch.setenv("EMAIL_FROM_ADDRESS", "support@example.com")
    monkeypatch.setenv("APP_URL", "https://example.com")
    outbox = []

    async def accept(self, url, *, headers, json):
        assert url == "https://api.resend.com/emails"
        outbox.append(json)
        return httpx.Response(200, json={"id": "test-message"}, request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx.AsyncClient, "post", accept)
    email = f"{uuid4()}@example.com"
    with TestClient(app) as client, psycopg.connect(url, autocommit=True) as conn:
        created = client.post("/api/auth/register", json=dict(
            email=email, password=OLD, full_name="Test Account", role="owner"))
        assert created.status_code == 201
        uid = created.json()["profile"]["user_id"]
        yield client, conn, email, uid, outbox


def request_code(client, email, outbox):
    sent = client.post(FORGOT, json={"email": email.upper()})
    assert sent.status_code == 202
    assert outbox[-1]["to"] == [email]
    code = re.search(r">([A-Z2-9]{12})</p>", outbox[-1]["html"])[1]
    assert code not in sent.text
    return dict(email=email, code=code, password=NEW)


def test_single_use_and_sessions(account):
    client, conn, email, uid, outbox = account
    cookie = client.cookies["rn_session"]
    assert client.post("/api/auth/login", json=dict(email=email, password=OLD)).status_code == 200
    body = request_code(client, email, outbox)
    assert body["code"] not in conn.execute(
        "SELECT code_hash FROM rn_password_resets WHERE user_id=%s", (uid,)).fetchone()[0]
    assert client.post(RESET, json={**body, "password": "short"}).status_code == 422
    assert client.post(RESET, json={**body, "password": "é" * 37}).status_code == 422
    assert client.post(RESET, json={**body, "email": "other@example.com"}).status_code == 400
    assert client.get("/api/me").status_code == 200
    body["code"] = body["code"].lower()
    with ThreadPoolExecutor(2) as executor:
        results = list(executor.map(lambda _: client.post(RESET, json=body).status_code, range(2)))
    assert sorted(results) == [204, 400]
    assert client.post(RESET, json=body).status_code == 400
    assert len(outbox) == 2 and "password changed" in outbox[-1]["subject"]
    assert NEW not in outbox[-1]["html"]
    assert client.get("/api/me").status_code == 401
    assert client.get("/api/me", headers={"cookie": "rn_session=" + cookie}).status_code == 401
    assert client.post("/api/auth/login", json=dict(email=email, password=OLD)).status_code == 401
    assert client.post("/api/auth/login", json=dict(email=email, password=NEW)).status_code == 200


def test_limits_expiration_and_resend(account):
    client, conn, email, uid, outbox = account
    first = request_code(client, email, outbox)
    assert client.post(FORGOT, json={"email": email}).status_code == 429
    assert len(outbox) == 1
    from routers.auth import _token_hash
    key = _token_hash("recovery:" + email)

    def advance():
        conn.execute("UPDATE rn_login_attempts SET attempted_at=attempted_at-interval '61 seconds' "
                     "WHERE attempt_key=%s", (key,))

    advance()
    second = request_code(client, email, outbox)
    assert client.post(RESET, json=first).status_code == 400
    for _ in range(4):
        assert client.post(RESET, json={**second, "code": "A" * 12}).status_code == 400
    assert client.post(RESET, json=second).status_code == 400
    advance()
    third = request_code(client, email, outbox)
    conn.execute("UPDATE rn_password_resets SET expires_at=NOW() WHERE user_id=%s", (uid,))
    assert client.post(RESET, json=third).status_code == 400
    advance()
    assert client.post(FORGOT, json={"email": email}).status_code == 429
    assert client.post("/api/auth/login", json=dict(email=email, password=OLD)).status_code == 200


def test_unknown_account_and_unavailable_delivery(account, monkeypatch):
    client, conn, email, uid, outbox = account
    unknown = f"{uuid4()}@example.com"
    monkeypatch.setenv("RESEND_API_KEY", "")
    for recipient in [email, unknown]:
        assert client.post(FORGOT, json={"email": recipient}).status_code == 503
    monkeypatch.setenv("RESEND_API_KEY", "test-only")
    response = client.post(FORGOT, json={"email": unknown})
    assert response.status_code == 202 and not outbox

    async def fail(**kwargs):
        return None

    monkeypatch.setattr(recovery, "send_email", fail)
    known = client.post(FORGOT, json={"email": email})
    assert (known.status_code, known.json()) == (response.status_code, response.json())
    assert not conn.execute("SELECT 1 FROM rn_password_resets WHERE user_id=%s", (uid,)).fetchone()
    assert client.get("/api/me").status_code == 200


async def test_brevo_is_opt_in_for_recovery_only(monkeypatch):
    monkeypatch.setenv("RESET_BREVO_API_KEY", "test-recovery-key")
    monkeypatch.setenv("EMAIL_FROM_ADDRESS", "support@example.com")
    monkeypatch.setenv("RESEND_API_KEY", "unused")

    async def accept(self, url, *, headers, json):
        assert url == "https://api.brevo.com/v3/smtp/email"
        assert headers == {"api-key": "test-recovery-key"}
        assert json["sender"]["email"] == "support@example.com"
        assert json["to"] == [{"email": "test@example.com"}]
        assert json["htmlContent"] == "<p>Notice</p>"
        return httpx.Response(201, json={"messageId": "accepted"}, request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx.AsyncClient, "post", accept)
    assert await recovery._send("test@example.com", "Test", "<p>Notice</p>")
