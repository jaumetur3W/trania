from datetime import UTC, datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core import email as email_mod
from app.core.config import get_settings
from app.core.security import verify_password
from app.models import PasswordResetToken, User
from app.modules.auth.router import reset_limiter


def _smtp_on(monkeypatch):
    monkeypatch.setenv("TRANIA_SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("TRANIA_SMTP_PORT", "587")
    monkeypatch.setenv("TRANIA_SMTP_USER", "mailer@example.com")
    monkeypatch.setenv("TRANIA_SMTP_PASSWORD", "app-pass")
    monkeypatch.setenv("TRANIA_SMTP_FROM", "no-reply@example.com")
    monkeypatch.setenv("TRANIA_APP_BASE_URL", "https://trania.example/trania")
    get_settings.cache_clear()
    reset_limiter._attempts.clear()
    reset_limiter._locks.clear()


def test_smtp_send_email_starttls_and_ssl(monkeypatch):
    sent = []

    class FakeSMTP:
        def __init__(self, host, port, timeout=None, context=None):
            self.host, self.port, self.timeout, self.context = host, port, timeout, context
            self.started_tls = False
            self.logged_in = None

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def ehlo(self):
            pass

        def starttls(self, context=None):
            self.started_tls = True

        def login(self, u, p):
            self.logged_in = (u, p)

        def send_message(self, msg):
            sent.append((self, msg))

    _smtp_on(monkeypatch)
    monkeypatch.setattr(email_mod.smtplib, "SMTP", FakeSMTP)
    assert email_mod.is_smtp_configured() is True
    assert email_mod.send_password_reset_email(
        "user@example.com", "Ana", "https://trania.example/trania/reset-password?token=abc", 30
    )
    srv, msg = sent[-1]
    assert srv.started_tls is True
    assert srv.logged_in == ("mailer@example.com", "app-pass")
    assert msg["To"] == "user@example.com"
    body = msg.get_body(preferencelist=("plain",)).get_content()
    assert "abc" in body
    html_part = msg.get_body(preferencelist=("html",)).get_content()
    assert "reset-password?token=abc" in html_part

    monkeypatch.setenv("TRANIA_SMTP_SSL", "true")
    monkeypatch.setenv("TRANIA_SMTP_PORT", "465")
    get_settings.cache_clear()
    monkeypatch.setattr(email_mod.smtplib, "SMTP_SSL", FakeSMTP)
    assert email_mod.send_password_changed_email("user@example.com", "Ana")
    get_settings.cache_clear()


def test_password_reset_requires_smtp(client: TestClient, monkeypatch):
    monkeypatch.delenv("TRANIA_SMTP_HOST", raising=False)
    get_settings.cache_clear()
    r = client.post("/auth/password-reset/request", json={"email": "nadie@example.com"})
    assert r.status_code == 503


def test_password_reset_full_flow_and_single_use(client: TestClient, db, monkeypatch):
    _smtp_on(monkeypatch)
    captured: list[tuple[str, str]] = []
    monkeypatch.setattr(
        "app.modules.auth.router.send_password_reset_email",
        lambda to, name, url, ttl: captured.append((to, url)) or True,
    )
    changed_notices: list[str] = []
    monkeypatch.setattr(
        "app.modules.auth.router.send_password_changed_email",
        lambda to, name: changed_notices.append(to) or True,
    )

    reg = client.post(
        "/auth/register",
        json={
            "email": "resetuser@example.com",
            "password": "clave-inicial-12",
            "first_name": "Lucia",
            "last_name": "Perez",
            "account_type": "independent",
            "accept_terms": True,
        },
    )
    assert reg.status_code == 201

    # Respuesta genérica aunque el email no exista
    miss = client.post("/auth/password-reset/request", json={"email": "noexiste@example.com"})
    assert miss.status_code == 200
    assert captured == []

    ok = client.post("/auth/password-reset/request", json={"email": "resetuser@example.com"})
    assert ok.status_code == 200
    assert len(captured) == 1
    assert captured[0][0] == "resetuser@example.com"

    token = parse_qs(urlparse(captured[0][1]).query)["token"][0]
    val = client.get(f"/auth/password-reset/validate?token={token}")
    assert val.status_code == 200
    assert val.json()["first_name"] == "Lucia"

    conf = client.post(
        "/auth/password-reset/confirm",
        json={"token": token, "new_password": "nueva-clave-segura-99"},
    )
    assert conf.status_code == 200
    assert changed_notices == ["resetuser@example.com"]

    # Reutilizar el token falla
    reuse = client.post(
        "/auth/password-reset/confirm",
        json={"token": token, "new_password": "otra-clave-segura-88"},
    )
    assert reuse.status_code == 400

    # Login con la nueva contraseña funciona y la antigua falla
    assert client.post("/auth/login", data={"username": "resetuser@example.com", "password": "clave-inicial-12"}).status_code == 401
    assert client.post("/auth/login", data={"username": "resetuser@example.com", "password": "nueva-clave-segura-99"}).status_code == 200

    user = db.scalar(select(User).where(User.email == "resetuser@example.com"))
    assert verify_password("nueva-clave-segura-99", user.password_hash)

    # Token caducado se rechaza
    row = db.scalar(select(PasswordResetToken).where(PasswordResetToken.user_id == user.id))
    assert row.used_at is not None
    row.used_at = None
    row.expires_at = datetime.now(UTC) - timedelta(minutes=1)
    db.commit()
    assert client.get(f"/auth/password-reset/validate?token={token}").status_code == 400
    get_settings.cache_clear()


def test_la_caducidad_del_token_respeta_la_zona_horaria_del_valor():
    """`expires_at` es timestamptz: con una sesión de BD que no vaya en UTC llega con otro offset, y tratarlo como UTC
    movería el instante (aceptaría tokens caducados o rechazaría vigentes)."""
    from types import SimpleNamespace

    from fastapi import HTTPException

    from app.modules.auth.router import _load_valid_reset_token

    user = SimpleNamespace(deleted_at=None, is_active=True, gym=None)
    plus5 = timezone(timedelta(hours=5))

    def load(expires_at):
        row = SimpleNamespace(used_at=None, expires_at=expires_at, user=user)
        db = SimpleNamespace(scalar=lambda *_a, **_k: row)
        return _load_valid_reset_token(db, "token-cualquiera-0123456789")

    # caducó hace 10 min, expresado con offset +05:00 (lectura local 16:50 si en UTC son las 11:50)
    expired = (datetime.now(UTC) - timedelta(minutes=10)).astimezone(plus5)
    try:
        load(expired)
        raise AssertionError("un token caducado se aceptó por tratar el offset como UTC")
    except HTTPException as e:
        assert e.status_code == 400
    # vigente 10 min más, con offset +05:00
    assert load((datetime.now(UTC) + timedelta(minutes=10)).astimezone(plus5)).used_at is None
    # sin zona horaria (naive) se interpreta como UTC
    assert load((datetime.now(UTC) + timedelta(minutes=10)).replace(tzinfo=None)).used_at is None
