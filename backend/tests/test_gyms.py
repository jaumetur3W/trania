from app.core.permissions import Role


def gym_body(**kw):
    return {"name": "Gym Nuevo", "slug": "gym-nuevo", **kw}


def test_superadmin_gym_lifecycle(client, make_user, auth):
    make_user("root@example.com", Role.SUPERADMIN)
    h = auth("root@example.com")
    r = client.post("/gyms", json=gym_body(city="Valencia"), headers=h)
    assert r.status_code == 201
    gid = r.json()["id"]
    assert client.post("/gyms", json=gym_body(), headers=h).status_code == 409  # slug duplicado
    r = client.patch(f"/gyms/{gid}", json={"name": "Renombrado", "settings": {"qr": True}}, headers=h)
    assert r.json()["name"] == "Renombrado" and r.json()["settings"] == {"qr": True}
    assert client.delete(f"/gyms/{gid}", headers=h).status_code == 204
    assert client.get(f"/gyms/{gid}", headers=h).json()["is_active"] is False
    r = client.patch(f"/gyms/{gid}", json={"is_active": True}, headers=h)
    assert r.json()["is_active"] is True
    assert len(client.get("/gyms", headers=h).json()) == 1


def test_invalid_input_rejected(client, make_user, auth):
    make_user("root@example.com", Role.SUPERADMIN)
    h = auth("root@example.com")
    for bad in ({"name": "X", "slug": "Mal Slug"}, {"name": "Ok Ok", "slug": "ok", "currency": "eu"}):
        assert client.post("/gyms", json=bad, headers=h).status_code == 422


def test_admin_cannot_create_or_deactivate_gyms(client, make_gym, make_user, auth):
    gym = make_gym()
    make_user("admin@example.com", Role.ADMIN, gym)
    h = auth("admin@example.com")
    assert client.post("/gyms", json=gym_body(), headers=h).status_code == 403
    assert client.delete(f"/gyms/{gym.id}", headers=h).status_code == 403


def test_admin_updates_own_gym_but_not_slug_or_status(client, make_gym, make_user, auth):
    gym = make_gym()
    make_user("admin@example.com", Role.ADMIN, gym)
    h = auth("admin@example.com")
    assert client.patch(f"/gyms/{gym.id}", json={"phone": "600000000"}, headers=h).status_code == 200
    assert client.patch(f"/gyms/{gym.id}", json={"slug": "otro"}, headers=h).status_code == 403
    assert client.patch(f"/gyms/{gym.id}", json={"is_active": False}, headers=h).status_code == 403


def test_tenant_isolation_between_gyms(client, make_gym, make_user, auth):
    a, b = make_gym("gym-a", "A"), make_gym("gym-b", "B")
    make_user("admin-a@example.com", Role.ADMIN, a)
    h = auth("admin-a@example.com")
    assert [g["slug"] for g in client.get("/gyms", headers=h).json()] == ["gym-a"]
    assert client.get(f"/gyms/{b.id}", headers=h).status_code == 404
    assert client.patch(f"/gyms/{b.id}", json={"name": "Hack"}, headers=h).status_code == 404


def test_trainer_and_member_cannot_update_gym(client, make_gym, make_user, auth):
    gym = make_gym()
    make_user("t@example.com", Role.TRAINER, gym)
    make_user("m@example.com", Role.MEMBER, gym)
    for e in ("t@example.com", "m@example.com"):
        h = auth(e)
        assert client.get(f"/gyms/{gym.id}", headers=h).status_code == 200
        assert client.patch(f"/gyms/{gym.id}", json={"name": "Nope"}, headers=h).status_code == 403


def test_deactivating_gym_locks_out_its_users(client, make_gym, make_user, auth):
    gym = make_gym()
    make_user("root@example.com", Role.SUPERADMIN)
    make_user("m@example.com", Role.MEMBER, gym)
    root, member = auth("root@example.com"), auth("m@example.com")
    client.delete(f"/gyms/{gym.id}", headers=root)
    assert client.get("/auth/me", headers=member).status_code == 401
    r = client.post("/auth/login", data={"username": "m@example.com", "password": "correct-horse-battery"})
    assert r.status_code == 401
