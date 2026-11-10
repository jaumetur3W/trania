from app.core.permissions import Role

NEW = {"email": "nuevo@example.com", "password": "una-clave-bien-larga", "first_name": "N",
       "last_name": "U", "role": "MEMBER"}


def test_admin_creates_user_in_own_gym_ignoring_gym_id(client, make_gym, make_user, auth):
    a, b = make_gym("gym-a", "A"), make_gym("gym-b", "B")
    make_user("admin@example.com", Role.ADMIN, a)
    h = auth("admin@example.com")
    r = client.post("/users", json={**NEW, "gym_id": str(b.id)}, headers=h)
    assert r.status_code == 201
    assert r.json()["gym_id"] == str(a.id)  # no puede crear en otro tenant
    assert "password" not in r.json() and "password_hash" not in r.json()
    assert auth("nuevo@example.com", "una-clave-bien-larga")  # el nuevo usuario puede entrar


def test_admin_cannot_create_superadmin(client, make_gym, make_user, auth):
    make_user("admin@example.com", Role.ADMIN, make_gym())
    h = auth("admin@example.com")
    assert client.post("/users", json={**NEW, "role": "SUPERADMIN"}, headers=h).status_code == 403


def test_superadmin_creates_in_any_gym_and_needs_gym_id(client, make_gym, make_user, auth):
    gym = make_gym()
    make_user("root@example.com", Role.SUPERADMIN)
    h = auth("root@example.com")
    assert client.post("/users", json={**NEW, "role": "ADMIN"}, headers=h).status_code == 422
    r = client.post("/users", json={**NEW, "role": "ADMIN", "gym_id": str(gym.id)}, headers=h)
    assert r.status_code == 201
    r = client.post("/users", json={**NEW, "email": "sa2@example.com", "role": "SUPERADMIN"}, headers=h)
    assert r.status_code == 201 and r.json()["gym_id"] is None


def test_validation_and_duplicates(client, make_gym, make_user, auth):
    make_user("admin@example.com", Role.ADMIN, make_gym())
    h = auth("admin@example.com")
    assert client.post("/users", json={**NEW, "password": "corta"}, headers=h).status_code == 422
    assert client.post("/users", json={**NEW, "email": "no-es-email"}, headers=h).status_code == 422
    assert client.post("/users", json=NEW, headers=h).status_code == 201
    dup = {**NEW, "email": "NUEVO@example.com"}
    assert client.post("/users", json=dup, headers=h).status_code == 409


def test_list_and_get_are_tenant_scoped(client, make_gym, make_user, auth):
    a, b = make_gym("gym-a", "A"), make_gym("gym-b", "B")
    make_user("admin-a@example.com", Role.ADMIN, a)
    make_user("m-a@example.com", Role.MEMBER, a)
    other = make_user("m-b@example.com", Role.MEMBER, b)
    h = auth("admin-a@example.com")
    emails = {u["email"] for u in client.get("/users", headers=h).json()}
    assert emails == {"admin-a@example.com", "m-a@example.com"}
    assert client.get(f"/users/{other.id}", headers=h).status_code == 404
    assert client.patch(f"/users/{other.id}", json={"first_name": "X"}, headers=h).status_code == 404
    assert client.delete(f"/users/{other.id}", headers=h).status_code == 404
    # el admin de A tampoco puede forzar ?gym_id=B
    forced = client.get(f"/users?gym_id={b.id}", headers=h).json()
    assert {u["email"] for u in forced} == emails


def test_superadmin_sees_all_users(client, make_gym, make_user, auth):
    make_user("root@example.com", Role.SUPERADMIN)
    make_user("m-a@example.com", Role.MEMBER, make_gym("gym-a", "A"))
    make_user("m-b@example.com", Role.MEMBER, make_gym("gym-b", "B"))
    assert len(client.get("/users", headers=auth("root@example.com")).json()) == 3


def test_trainer_and_member_cannot_manage_users(client, make_gym, make_user, auth):
    gym = make_gym()
    t = make_user("t@example.com", Role.TRAINER, gym)
    make_user("m@example.com", Role.MEMBER, gym)
    for e in ("t@example.com", "m@example.com"):
        h = auth(e)
        assert client.get("/users", headers=h).status_code == 403
        assert client.post("/users", json=NEW, headers=h).status_code == 403
        assert client.patch(f"/users/{t.id}", json={"first_name": "X"}, headers=h).status_code == 403


def test_update_role_password_and_privilege_rules(client, make_gym, make_user, auth):
    gym = make_gym()
    admin = make_user("admin@example.com", Role.ADMIN, gym)
    m = make_user("m@example.com", Role.MEMBER, gym)
    root = make_user("root@example.com", Role.SUPERADMIN)
    h = auth("admin@example.com")
    r = client.patch(f"/users/{m.id}", json={"role": "TRAINER"}, headers=h)
    assert r.status_code == 200 and r.json()["role"] == "TRAINER"
    r = client.patch(f"/users/{m.id}", json={"password": "otra-clave-muy-larga"}, headers=h)
    assert r.status_code == 200
    assert auth("m@example.com", "otra-clave-muy-larga")
    assert client.patch(f"/users/{admin.id}", json={"password": "mi-nueva-clave-privada"}, headers=h).status_code == 200
    h = auth("admin@example.com", "mi-nueva-clave-privada")
    assert client.patch(f"/users/{m.id}", json={"role": "SUPERADMIN"}, headers=h).status_code == 403
    assert client.patch(f"/users/{admin.id}", json={"is_active": False}, headers=h).status_code == 400
    assert client.patch(f"/users/{admin.id}", json={"role": "MEMBER"}, headers=h).status_code == 400
    assert client.patch(f"/users/{root.id}", json={"first_name": "X"}, headers=h).status_code == 404


def test_soft_delete_blocks_access_and_frees_email(client, db, make_gym, make_user, auth):
    from app.models import User

    gym = make_gym()
    make_user("admin@example.com", Role.ADMIN, gym)
    m = make_user("m@example.com", Role.MEMBER, gym)
    h, hm = auth("admin@example.com"), auth("m@example.com")
    assert client.delete(f"/users/{m.id}", headers=h).status_code == 204
    assert client.get("/auth/me", headers=hm).status_code == 401
    assert client.get(f"/users/{m.id}", headers=h).status_code == 404
    db.expire_all()
    assert db.get(User, m.id).deleted_at is not None  # el registro se conserva (baja lógica)
    assert client.post("/users", json={**NEW, "email": "m@example.com"}, headers=h).status_code == 201
    me = client.get("/auth/me", headers=h).json()
    assert client.delete(f"/users/{me['id']}", headers=h).status_code == 400


def test_mutations_are_audited(client, db, make_gym, make_user, auth):
    from sqlalchemy import select

    from app.models import AuditLog

    make_user("admin@example.com", Role.ADMIN, make_gym())
    h = auth("admin@example.com")
    uid = client.post("/users", json=NEW, headers=h).json()["id"]
    client.patch(f"/users/{uid}", json={"password": "otra-clave-muy-larga"}, headers=h)
    client.delete(f"/users/{uid}", headers=h)
    logs = list(db.scalars(select(AuditLog).where(AuditLog.entity_id == uid)))
    assert [entry.action for entry in logs] == ["user.create", "user.update", "user.delete"]
    assert "otra-clave" not in str([entry.details for entry in logs])
