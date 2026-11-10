from app.core.permissions import Role


def gym_body(**kw):
    return {"name": "Gym Nuevo", **kw}


def test_superadmin_gym_lifecycle(client, make_user, auth):
    make_user("root@example.com", Role.SUPERADMIN)
    h = auth("root@example.com")
    r = client.post("/gyms", json=gym_body(name="Gym Nuevo! ", city="Valencia"), headers=h)
    assert r.status_code == 201
    gid = r.json()["id"]
    assert r.json()["slug"] == "gym-nuevo"
    second = client.post("/gyms", json=gym_body(), headers=h)
    assert second.status_code == 201 and second.json()["slug"] == "gym-nuevo-2"
    r = client.patch(f"/gyms/{gid}", json={"name": "Renombrado", "settings": {"qr": True}}, headers=h)
    assert r.json()["name"] == "Renombrado" and r.json()["settings"] == {"qr": True}
    assert client.delete(f"/gyms/{gid}", headers=h).status_code == 204
    assert client.get(f"/gyms/{gid}", headers=h).json()["is_active"] is False
    r = client.patch(f"/gyms/{gid}", json={"is_active": True}, headers=h)
    assert r.json()["is_active"] is True
    assert len(client.get("/gyms", headers=h).json()) == 2


def test_invalid_input_rejected(client, make_user, auth):
    make_user("root@example.com", Role.SUPERADMIN)
    h = auth("root@example.com")
    for bad in ({"name": "X"}, {"name": "Ok Ok", "currency": "eu"}, {"name": "Valid Gym", "pulleys": -1}):
        assert client.post("/gyms", json=bad, headers=h).status_code == 422


def test_gym_names_are_unique_and_editable(client, make_user, auth):
    make_user("root@example.com", Role.SUPERADMIN)
    h = auth("root@example.com")
    first = client.post("/gyms", json={"name": "Centro Uno"}, headers=h)
    assert first.status_code == 201
    gym_id = first.json()["id"]
    assert client.post("/gyms", json={"name": " centro uno "}, headers=h).status_code == 409
    assert client.patch(f"/gyms/{gym_id}", json={"name": "Centro Renovado"}, headers=h).json()["name"] == "Centro Renovado"
    assert client.post("/gyms", json={"name": "Centro Renovado"}, headers=h).status_code == 409


def test_gym_creation_creates_main_room_and_optional_inventory(client, make_user, auth):
    make_user("root@example.com", Role.SUPERADMIN)
    h = auth("root@example.com")
    response = client.post(
        "/gyms",
        json={
            "name": "Gimnàs Ágora",
            "additional_rooms": 2,
            "pulleys": 2,
            "benches": 1,
            "dumbbells": 3,
        },
        headers=h,
    )
    assert response.status_code == 201, response.text
    assert response.json()["slug"] == "gimnas-agora"
    gym_id = response.json()["id"]
    rooms = client.get(f"/rooms?gym_id={gym_id}", headers=h).json()
    equipment = client.get(f"/equipment?gym_id={gym_id}", headers=h).json()
    assert {room["name"] for room in rooms} == {"Sala principal", "Sala 2", "Sala 3"}
    assert len(equipment) == 6
    main_room_id = next(room["id"] for room in rooms if room["name"] == "Sala principal")
    assert {item["room_id"] for item in equipment} == {main_room_id}
    assert {item["category"] for item in equipment} == {"pulley", "bench", "dumbbell"}


def test_gym_creation_without_optional_inventory(client, make_user, auth):
    make_user("root@example.com", Role.SUPERADMIN)
    h = auth("root@example.com")
    response = client.post("/gyms", json={"name": "Gimnasio Vacío"}, headers=h)
    assert response.status_code == 201, response.text
    gym_id = response.json()["id"]
    assert [room["name"] for room in client.get(f"/rooms?gym_id={gym_id}", headers=h).json()] == ["Sala principal"]
    assert client.get(f"/equipment?gym_id={gym_id}", headers=h).json() == []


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


def test_gym_creation_creates_admin_user_and_main_room(client, make_user, auth):
    make_user("root@example.com", Role.SUPERADMIN)
    h = auth("root@example.com")
    r = client.post(
        "/gyms",
        json={"name": "Spartan Gym", "admin_password": "super-secure-password-123"},
        headers=h,
    )
    assert r.status_code == 201
    gym_data = r.json()
    assert gym_data["slug"] == "spartan-gym"
    assert gym_data["admin_email"] == "admin@spartan-gym.trania"

    # Verificar que el usuario administrador fue creado y puede autenticarse
    login_res = client.post(
        "/auth/login",
        data={"username": "admin@spartan-gym.trania", "password": "super-secure-password-123"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]
    me = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"}).json()
    assert me["email"] == "admin@spartan-gym.trania"
    assert me["role"] == "ADMIN"
    assert me["gym_id"] == gym_data["id"]

    # Verificar que la sala principal fue creada
    rooms = client.get(f"/rooms?gym_id={gym_data['id']}", headers=h).json()
    assert len(rooms) == 1
    assert rooms[0]["name"] == "Sala principal"

