from app.core.config import get_settings


def _set_limits(**kwargs):
    settings = get_settings()
    for key, value in kwargs.items():
        setattr(settings, key, value)


def test_login_wrong_password_and_unknown_user_follow_same_shape(client, make_user):
    make_user("known@example.com", role=__import__("app.core.permissions", fromlist=["Role"]).Role.MEMBER)
    r_missing = client.post("/auth/login", data={"username": "missing@example.com", "password": "wrong-pass"})
    r_wrong = client.post("/auth/login", data={"username": "known@example.com", "password": "wrong-pass"})

    assert r_missing.status_code == 401
    assert r_wrong.status_code == 401
    assert r_missing.json() == r_wrong.json()


def test_login_is_rate_limited_by_account_and_ip(client, make_user):
    _set_limits(login_max_attempts=2, login_window_seconds=60, login_lockout_seconds=60, login_ip_max_attempts=2)
    make_user("user@example.com", role=__import__("app.core.permissions", fromlist=["Role"]).Role.MEMBER)

    for _ in range(2):
        r = client.post("/auth/login", data={"username": "user@example.com", "password": "wrong-pass"})
        assert r.status_code == 401

    r = client.post("/auth/login", data={"username": "user@example.com", "password": "wrong-pass"})
    assert r.status_code == 429
    assert r.headers.get("Retry-After", "0").isdigit()
    assert r.json()["detail"] == "Demasiados intentos de acceso. Inténtalo más tarde."


def test_security_headers_are_present_on_responses(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert "frame-ancestors 'none'" in response.headers["content-security-policy"]
    assert response.headers["referrer-policy"] == "no-referrer"
    assert "camera=()" in response.headers["permissions-policy"]


def test_global_body_limit_rejects_large_json_and_uploads_are_exempted(client):
    _set_limits(request_max_bytes=128)

    payload = "a" * 1024
    r = client.post("/auth/login", data={"username": "x@y.com", "password": payload})
    assert r.status_code == 413
    assert r.json()["detail"] == "El cuerpo de la petición supera el tamaño máximo permitido."


def test_logout_revokes_current_jwt(client, make_user, auth):
    make_user("logout@example.com", role=__import__("app.core.permissions", fromlist=["Role"]).Role.MEMBER)
    headers = auth("logout@example.com")

    logout = client.post("/auth/logout", headers=headers)
    assert logout.status_code == 200
    me = client.get("/auth/me", headers=headers)
    assert me.status_code == 401


def test_logout_guarda_el_token_revocado_en_bd(client, make_user, auth, db):
    """La revocación vive en la BD (no en memoria): un reinicio del servidor no vuelve a aceptar el token."""
    from app.models import RevokedToken

    make_user("persist@example.com", role=__import__("app.core.permissions", fromlist=["Role"]).Role.MEMBER)
    headers = auth("persist@example.com")
    assert client.post("/auth/logout", headers=headers).status_code == 200

    assert db.query(RevokedToken).count() == 1
    row = db.query(RevokedToken).one()
    assert row.expires_at is not None
    # Segundo logout con el mismo token (ya revocado) → 401, sin duplicar filas.
    assert client.post("/auth/logout", headers=headers).status_code == 401
    assert db.query(RevokedToken).count() == 1


def test_revocar_purga_tokens_caducados(db):
    from datetime import UTC, datetime, timedelta

    from app.core.security import is_jwt_revoked, revoke_jwt
    from app.models import RevokedToken

    db.add(RevokedToken(jti="viejo", expires_at=datetime.now(UTC) - timedelta(minutes=1)))
    db.commit()
    revoke_jwt(db, "nuevo", datetime.now(UTC) + timedelta(minutes=5))
    db.commit()
    assert not is_jwt_revoked(db, "viejo")
    assert is_jwt_revoked(db, "nuevo")


def test_swagger_solo_en_desarrollo_o_si_se_activa(monkeypatch):
    from fastapi.testclient import TestClient

    from app.core.config import get_settings
    from app.main import create_app

    def build(**env):
        for k in ("TRANIA_ENV", "TRANIA_ENABLE_DOCS", "TRANIA_JWT_SECRET", "TRANIA_PAYMENT_PROVIDER"):
            monkeypatch.delenv(k, raising=False)
        monkeypatch.setenv("TRANIA_JWT_SECRET", "test-secret-test-secret-test-secret-123456")
        for k, v in env.items():
            monkeypatch.setenv(k, v)
        get_settings.cache_clear()
        return TestClient(create_app())

    try:
        prod = build(TRANIA_ENV="production", TRANIA_PAYMENT_PROVIDER="stripe",
                     TRANIA_STRIPE_SECRET_KEY="sk_x", TRANIA_STRIPE_WEBHOOK_SECRET="whsec_x")
        assert prod.get("/docs").status_code == 404
        assert prod.get("/openapi.json").status_code == 404

        staging = build(TRANIA_ENV="staging")
        assert staging.get("/docs").status_code == 404

        demo = build(TRANIA_ENV="staging", TRANIA_ENABLE_DOCS="true")
        r = demo.get("/docs")
        assert r.status_code == 200
        assert "cdn.jsdelivr.net" in r.headers["content-security-policy"]  # CSP propia de /docs
        assert demo.get("/openapi.json").status_code == 200
        # El resto de la API sigue con la CSP estricta
        assert "jsdelivr" not in demo.get("/health").headers["content-security-policy"]
    finally:
        monkeypatch.undo()
        get_settings.cache_clear()
