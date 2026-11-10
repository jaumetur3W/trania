from datetime import UTC, datetime, timedelta

import jwt

from app.core.config import get_settings
from app.core.permissions import Role


def test_login_and_me(client, make_gym, make_user, auth):
    gym = make_gym()
    make_user("Ana@Example.com", Role.MEMBER, gym)
    h = auth("ana@example.com")  # el email no distingue mayúsculas
    me = client.get("/auth/me", headers=h).json()
    assert me["email"].lower() == "ana@example.com" and me["role"] == "MEMBER"
    assert me["gym_id"] == str(gym.id) and "gyms:read_own" in me["permissions"]


def test_login_wrong_password_and_unknown_user_same_error(client, make_gym, make_user):
    make_user("a@example.com", Role.MEMBER, make_gym())
    r1 = client.post("/auth/login", data={"username": "a@example.com", "password": "mala-mala-mala"})
    r2 = client.post("/auth/login", data={"username": "no@example.com", "password": "mala-mala-mala"})
    assert r1.status_code == r2.status_code == 401 and r1.json() == r2.json()


def test_inactive_user_cannot_login_or_use_token(client, db, make_gym, make_user, auth):
    u = make_user("a@example.com", Role.MEMBER, make_gym())
    h = auth("a@example.com")
    u.is_active = False
    db.commit()
    assert client.get("/auth/me", headers=h).status_code == 401
    r = client.post("/auth/login", data={"username": "a@example.com", "password": "correct-horse-battery"})
    assert r.status_code == 401


def test_requires_valid_token(client, make_user):
    assert client.get("/auth/me").status_code == 401
    assert client.get("/auth/me", headers={"Authorization": "Bearer basura"}).status_code == 401


def _token(sub, **over):
    s = get_settings()
    payload = {"sub": str(sub), "aud": s.jwt_audience,
               "exp": datetime.now(UTC) + timedelta(minutes=5), "jti": "t-" + str(sub), **over}
    return jwt.encode(payload, over.pop("_key", s.jwt_secret), algorithm="HS256")


def test_rejects_expired_wrong_audience_and_wrong_signature(client, make_gym, make_user):
    u = make_user("a@example.com", Role.MEMBER, make_gym())
    ok = {"Authorization": f"Bearer {_token(u.id)}"}
    assert client.get("/auth/me", headers=ok).status_code == 200
    past = datetime.now(UTC) - timedelta(minutes=1)
    for bad in (_token(u.id, exp=past), _token(u.id, aud="otra")):
        assert client.get("/auth/me", headers={"Authorization": f"Bearer {bad}"}).status_code == 401
    forged = jwt.encode({"sub": str(u.id), "aud": "trania",
                         "exp": datetime.now(UTC) + timedelta(minutes=5)}, "otra-clave-distinta-1234567890123", algorithm="HS256")
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401
    none_alg = jwt.encode({"sub": str(u.id), "aud": "trania"}, key=None, algorithm="none")
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {none_alg}"}).status_code == 401


def test_login_is_audited(client, db, make_gym, make_user, auth):
    from sqlalchemy import select

    from app.models import AuditLog

    make_user("a@example.com", Role.MEMBER, make_gym())
    auth("a@example.com")
    client.post("/auth/login", data={"username": "a@example.com", "password": "mal-mal-mal-mal"})
    actions = set(db.scalars(select(AuditLog.action)))
    assert {"auth.login", "auth.login_failed"} <= actions


def test_me_works_for_cli_created_reserved_domain_email(client, make_user, auth):
    make_user("admin@trania.local", Role.SUPERADMIN)  # el CLI no valida el dominio
    assert client.get("/auth/me", headers=auth("admin@trania.local")).status_code == 200
