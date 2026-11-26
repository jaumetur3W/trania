from app.core.permissions import Role


def _plan(client, h, price=3000):
    return client.post("/plans", json={"name": "Mensual", "price_cents": price, "duration_days": 30}, headers=h).json()


def test_register_join_by_payment_and_isolation(client, make_gym, make_user, auth):
    gym = make_gym()
    make_user("admin@example.com", Role.ADMIN, gym)
    ha = auth("admin@example.com")
    plan = _plan(client, ha)

    r = client.post("/auth/register", json={"accept_terms": True, "email": "Nuevo@Example.com", "password": "clave-larga-segura-1",
                                            "first_name": "Nu", "last_name": "Evo"})
    assert r.status_code == 201 and r.json()["gym_id"] is None and r.json()["role"] == "MEMBER"
    assert client.post("/auth/register", json={"accept_terms": True, "email": "nuevo@example.com", "password": "clave-larga-segura-1",
                                               "first_name": "A", "last_name": "B"}).status_code == 409
    h = auth("nuevo@example.com", "clave-larga-segura-1")

    # sin gimnasio no puede operar sobre ningún tenant (403, no 500)
    assert client.get("/members", headers=h).status_code == 403
    assert client.get("/classes", headers=h).status_code == 403
    # el staff de un gimnasio no puede usar el catálogo de onboarding
    assert client.get("/onboarding/gyms", headers=ha).status_code == 403

    gyms = client.get("/onboarding/gyms", headers=h).json()
    assert [g["id"] for g in gyms] == [str(gym.id)]
    plans = client.get(f"/onboarding/gyms/{gym.id}/plans", headers=h).json()
    assert [p["id"] for p in plans] == [plan["id"]]

    co = client.post("/onboarding/join", json={"gym_id": str(gym.id), "plan_id": plan["id"]}, headers=h)
    assert co.status_code == 201 and co.json()["simulated"]
    me = client.get("/auth/me", headers=h).json()
    assert me["gym_id"] is None  # aún no pagó

    done = client.post(f"/me/checkout/{co.json()['id']}/simulate", headers=h).json()
    assert done["status"] == "completed"
    me = client.get("/auth/me", headers=h).json()
    assert me["gym_id"] == str(gym.id) and me["gym_name"]
    assert client.get("/onboarding/gyms", headers=h).status_code == 403  # ya es socio
    assert client.get("/me/memberships", headers=h).status_code == 200


def test_rejected_payment_does_not_join(client, make_gym, make_user, auth):
    gym = make_gym()
    make_user("admin@example.com", Role.ADMIN, gym)
    plan = _plan(client, auth("admin@example.com"))
    client.post("/auth/register", json={"accept_terms": True, "email": "x@example.com", "password": "clave-larga-segura-1",
                                        "first_name": "X", "last_name": "Y"})
    h = auth("x@example.com", "clave-larga-segura-1")
    co = client.post("/onboarding/join", json={"gym_id": str(gym.id), "plan_id": plan["id"]}, headers=h).json()
    client.post(f"/me/checkout/{co['id']}/simulate?approve=false", headers=h)
    assert client.get("/auth/me", headers=h).json()["gym_id"] is None


def test_superadmin_lists_everyone_including_unaffiliated(client, make_gym, make_user, auth):
    gym = make_gym()
    make_user("root@example.com", Role.SUPERADMIN)
    make_user("m@example.com", Role.MEMBER, gym)
    make_user("t@example.com", Role.TRAINER, gym)
    client.post("/auth/register", json={"accept_terms": True, "email": "libre@example.com", "password": "clave-larga-segura-1",
                                        "first_name": "L", "last_name": "B"})
    h = auth("root@example.com")
    emails = {u["email"] for u in client.get("/users", headers=h).json()}
    assert {"m@example.com", "t@example.com", "libre@example.com", "root@example.com"} <= emails
    free = client.get("/users?unaffiliated=true", headers=h).json()
    assert [u["email"] for u in free] == ["libre@example.com"]
    assert [u["email"] for u in client.get("/users?role=TRAINER", headers=h).json()] == ["t@example.com"]
    assert all(u["gym_name"] for u in client.get("/users", headers=h).json() if u["gym_id"])
