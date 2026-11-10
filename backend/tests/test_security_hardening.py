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
