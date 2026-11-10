import time

NEW = "nueva-clave-segura-1"


def login(client, email, pw):
    return client.post("/auth/login", data={"username": email, "password": pw})


def test_admin_sets_a_password_and_old_sessions_die(client, world):
    ha = world.h["admin"]
    old_session = world.h["member"]
    uid = str(world.users["member"].id)
    assert client.get("/auth/me", headers=old_session).status_code == 200
    time.sleep(1.1)                                   # los JWT tienen resolución de segundos
    r = client.post(f"/users/{uid}/reset-password", json={"new_password": NEW}, headers=ha)
    assert r.status_code == 200 and r.json()["temporary_password"] is None
    assert client.get("/auth/me", headers=old_session).status_code == 401          # sesión previa invalidada
    assert login(client, "member-a@example.com", "correct-horse-battery").status_code == 401
    new = login(client, "member-a@example.com", NEW)
    assert new.status_code == 200
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {new.json()['access_token']}"}).status_code == 200


def test_admin_can_generate_a_temporary_password(client, world):
    r = client.post(f"/users/{world.users['member'].id}/reset-password", headers=world.h["admin"])
    assert r.status_code == 200
    temp = r.json()["temporary_password"]
    assert temp and len(temp) >= 12
    assert login(client, "member-a@example.com", temp).status_code == 200


def test_reset_rules_and_isolation(client, world):
    ha, hb = world.h["admin"], world.h["admin_b"]
    uid = str(world.users["member"].id)
    assert client.post(f"/users/{uid}/reset-password", json={"new_password": NEW}, headers=hb).status_code == 404     # otro gimnasio
    assert client.post(f"/users/{world.users['root'].id}/reset-password", json={"new_password": NEW}, headers=ha).status_code == 404
    assert client.post(f"/users/{world.users['admin'].id}/reset-password", json={"new_password": NEW}, headers=ha).status_code == 400  # a sí mismo
    assert client.post(f"/users/{uid}/reset-password", json={"new_password": "corta"}, headers=ha).status_code == 422
    for who in ("trainer", "member"):
        assert client.post(f"/users/{uid}/reset-password", json={"new_password": NEW}, headers=world.h[who]).status_code == 403
    assert client.post(f"/users/{uid}/reset-password", json={"new_password": NEW}).status_code == 401
    assert client.post(f"/users/{uid}/reset-password", json={"new_password": NEW}, headers=world.h["root"]).status_code == 200


def test_reset_is_audited_without_the_password(client, world, db):
    from sqlalchemy import select

    from app.models import AuditLog
    client.post(f"/users/{world.users['member'].id}/reset-password", json={"new_password": NEW}, headers=world.h["admin"])
    client.post(f"/users/{world.users['trainer'].id}/reset-password", headers=world.h["admin"])
    rows = list(db.scalars(select(AuditLog).where(AuditLog.action == "user.password_reset")))
    assert len(rows) == 2 and [r.details for r in rows] == [{"generated": False}, {"generated": True}]
    assert NEW not in str([r.details for r in rows])


def test_patch_with_password_also_invalidates_sessions(client, world):
    old = world.h["member"]
    time.sleep(1.1)
    assert client.patch(f"/users/{world.users['member'].id}", json={"password": NEW}, headers=world.h["admin"]).status_code == 200
    assert client.get("/auth/me", headers=old).status_code == 401


def test_change_own_password(client, world, make_user, auth):
    hm = world.h["member"]
    assert client.post("/auth/change-password", json={"current_password": "equivocada-1234", "new_password": NEW}, headers=hm).status_code == 403
    assert client.post("/auth/change-password", json={"current_password": "correct-horse-battery", "new_password": "corta"}, headers=hm).status_code == 422
    assert client.post("/auth/change-password", json={"current_password": "correct-horse-battery", "new_password": "correct-horse-battery"}, headers=hm).status_code == 422
    time.sleep(1.1)
    r = client.post("/auth/change-password", json={"current_password": "correct-horse-battery", "new_password": NEW}, headers=hm)
    assert r.status_code == 200
    assert client.get("/auth/me", headers=hm).status_code == 401                    # la sesión antigua se cierra
    fresh = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert client.get("/auth/me", headers=fresh).status_code == 200                 # el token devuelto sí vale
    assert login(client, "member-a@example.com", NEW).status_code == 200
    assert login(client, "member-a@example.com", "correct-horse-battery").status_code == 401


def test_external_auth_provider_blocks_local_password_changes(client, world, monkeypatch):
    from app.core.config import Settings
    from app.modules.auth import router as auth_router
    from app.modules.users import router as users_router

    s = Settings(env="test", auth_provider="supabase", jwt_secret="test-secret-test-secret-test-secret-123456")
    monkeypatch.setattr(users_router, "get_settings", lambda: s)
    monkeypatch.setattr(auth_router, "get_settings", lambda: s)
    assert client.post(f"/users/{world.users['member'].id}/reset-password", json={"new_password": NEW}, headers=world.h["admin"]).status_code == 409
    assert client.post("/auth/change-password", json={"current_password": "x", "new_password": NEW}, headers=world.h["member"]).status_code == 409

