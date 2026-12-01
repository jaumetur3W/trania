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
    assert client.get("/onboarding/gyms", headers=h).status_code == 200  # puede seguir mirando otros gimnasios (varios a la vez)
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


PW = "clave-larga-segura-1"


def _personal_user_with_history(client, auth):
    """Cuenta libre con perfil, rutina, un entreno completado y una medida de peso."""
    assert client.post("/auth/register", json={"accept_terms": True, "email": "libre@example.com", "password": PW, "first_name": "Li", "last_name": "Bre",
                                               "account_type": "independent"}).status_code == 201
    h = auth("libre@example.com", PW)
    assert client.put("/me/sport-profile", json={"goal": "hypertrophy", "experience_level": "intermediate", "days_per_week": 3,
                                                 "session_minutes": 60, "health_data_consent": True}, headers=h).status_code == 200
    plan = client.post("/me/workout-plans/generate", headers=h).json()
    log = client.post("/me/workouts/start", json={"session_id": plan["sessions"][0]["id"]}, headers=h).json()
    ex = log["exercises"][0]
    assert client.post(f"/me/workouts/{log['id']}/exercises/{ex['id']}/sets", json={"reps": 8, "weight_kg": 60, "rir": 2}, headers=h).status_code == 201
    assert client.post(f"/me/workouts/{log['id']}/finish", json={"feeling": 4}, headers=h).status_code == 200
    assert client.put("/me/measurements", json={"weight_kg": 80.5}, headers=h).status_code == 200
    return h, plan, log


def test_personal_user_can_join_a_gym_and_keeps_their_history(client, make_gym, make_user, auth, db):
    from sqlalchemy import select

    from app.models import Gym, Member
    gym = make_gym(plan_tier="pro")
    make_user("admin@example.com", Role.ADMIN, gym)
    plan = _plan(client, auth("admin@example.com"))
    h, my_plan, log = _personal_user_with_history(client, auth)
    me = client.get("/auth/me", headers=h).json()
    personal_gym_id = me["gym_id"]
    assert me["account_type"] == "personal"

    # la ve como cualquier usuario sin gimnasio: catálogo, tarifas y pago
    assert [g["id"] for g in client.get("/onboarding/gyms", headers=h).json()] == [str(gym.id)]
    co = client.post("/onboarding/join", json={"gym_id": str(gym.id), "plan_id": plan["id"]}, headers=h)
    assert co.status_code == 201, co.text
    # mientras no paga, sigue en su espacio y conserva todo
    assert client.get("/auth/me", headers=h).json()["gym_id"] == personal_gym_id
    assert client.get("/me/measurements", headers=h).json()[0]["weight_kg"] == 80.5
    # un pago rechazado no mueve nada
    other = client.post("/onboarding/join", json={"gym_id": str(gym.id), "plan_id": plan["id"]}, headers=h).json()
    client.post(f"/me/checkout/{other['id']}/simulate?approve=false", headers=h)
    assert client.get("/auth/me", headers=h).json()["gym_id"] == personal_gym_id

    co2 = client.post("/onboarding/join", json={"gym_id": str(gym.id), "plan_id": plan["id"]}, headers=h).json()
    assert client.post(f"/me/checkout/{co2['id']}/simulate", headers=h).json()["status"] == "completed"

    me = client.get("/auth/me", headers=h).json()
    assert me["gym_id"] == str(gym.id) and me["account_type"] == "gym"
    # TODO el historial viene con él
    assert client.get("/me/measurements", headers=h).json()[0]["weight_kg"] == 80.5
    assert [p["id"] for p in client.get("/me/workout-plans", headers=h).json()] == [my_plan["id"]]
    hist = client.get("/me/workouts", headers=h).json()
    assert [w["id"] for w in hist] == [log["id"]] and hist[0]["session_id"] == my_plan["sessions"][0]["id"]
    assert client.get("/me/sport-profile", headers=h).status_code == 200
    assert client.get("/me/records", headers=h).json()
    # una sola ficha viva, la del gimnasio; el espacio personal queda cerrado y sin socio
    db.expire_all()
    live = list(db.scalars(select(Member).where(Member.user_id == me["id"], Member.deleted_at.is_(None))))
    assert len(live) == 1 and live[0].gym_id == gym.id and live[0].status == "active"
    assert db.get(Gym, personal_gym_id).is_active is False
    assert client.get("/onboarding/gyms", headers=h).status_code == 200  # varios gimnasios a la vez


def test_gym_staff_and_other_users_cannot_read_someone_elses_checkout(client, make_gym, make_user, auth):
    gym = make_gym(plan_tier="pro")
    make_user("admin@example.com", Role.ADMIN, gym)
    plan = _plan(client, auth("admin@example.com"))
    h, _, _ = _personal_user_with_history(client, auth)
    co = client.post("/onboarding/join", json={"gym_id": str(gym.id), "plan_id": plan["id"]}, headers=h).json()
    client.post("/auth/register", json={"accept_terms": True, "email": "otro@example.com", "password": PW, "first_name": "O", "last_name": "T"})
    ho = auth("otro@example.com", PW)
    assert client.get(f"/me/checkout/{co['id']}", headers=ho).status_code in (403, 404)
    assert client.post(f"/me/checkout/{co['id']}/simulate", headers=ho).status_code in (403, 404)
    assert client.get(f"/me/checkout/{co['id']}", headers=h).status_code == 200
