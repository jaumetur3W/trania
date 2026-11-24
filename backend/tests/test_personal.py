"""Entrenar sin gimnasio: espacio personal (tenant kind='personal', un único socio)."""
import io

from sqlalchemy import select

from app.core.permissions import Role
from app.models import Exercise, Gym, Member
from tests.test_tracking import PROFILE

PW = "clave-larga-segura-1"


def register(client, auth, email="yo@example.com", account_type="independent"):
    r = client.post("/auth/register", json={"email": email, "password": PW, "first_name": "Yo", "last_name": "Solo",
                                            "account_type": account_type})
    assert r.status_code == 201, r.text
    return r.json(), auth(email, PW)


def exid(db, slug):
    return str(db.scalar(select(Exercise.id).where(Exercise.slug == slug, Exercise.gym_id.is_(None))))


def test_independent_registration_creates_a_private_personal_space(client, auth, db):
    me, h = register(client, auth)
    assert me["account_type"] == "personal" and me["gym_id"] and me["gym_plan_tier"] == "personal"
    assert {"tracking", "intelligence", "explainability", "wellness"} <= set(me["gym_plan_features"])
    gym = db.get(Gym, me["gym_id"])
    assert gym.kind == "personal" and gym.plan_price_cents == 0 and gym.email is None      # sin copiar datos personales
    members = list(db.scalars(select(Member).where(Member.gym_id == gym.id)))
    assert len(members) == 1 and members[0].status == "active"
    again = client.get("/auth/me", headers=h).json()
    assert again["account_type"] == "personal"


def test_default_registration_is_unchanged_and_activation_is_idempotent(client, auth):
    me, h = register(client, auth, account_type="gym")
    assert me["gym_id"] is None and me["account_type"] is None
    a = client.post("/me/personal/activate", headers=h)
    assert a.status_code == 201 and a.json()["account_type"] == "personal"
    b = client.post("/me/personal/activate", headers=h)
    assert b.status_code == 201 and b.json()["gym_id"] == a.json()["gym_id"]


def test_full_training_flow_without_any_gym(client, auth, db):
    _, h = register(client, auth)
    assert client.put("/me/sport-profile", json=PROFILE, headers=h).status_code == 200
    plan = client.post("/me/workout-plans/generate", headers=h)
    assert plan.status_code == 201, plan.text
    s = plan.json()["sessions"][0]
    log = client.post("/me/workouts/start", json={"session_id": s["id"]}, headers=h).json()
    for ex in log["exercises"]:
        for _ in range(3):
            assert client.post(f"/me/workouts/{log['id']}/exercises/{ex['id']}/sets", json={"reps": 8, "weight_kg": 40, "rir": 2},
                               headers=h).status_code == 201
    done = client.post(f"/me/workouts/{log['id']}/finish", json={"feeling": 4}, headers=h).json()
    assert done["status"] == "completed" and done["volume_kg"] > 0 and done["recommendations"]
    assert client.get("/me/records", headers=h).json()
    vol = client.get("/me/volume/weekly", headers=h).json()
    assert vol["total_effective_sets"] > 0 and vol["plan_name"]
    assert client.get("/me/explain/routine", headers=h).status_code == 200
    assert client.get("/me/adaptation", headers=h).status_code in (200, 404)
    # entrenamiento libre + Smart Swap (sin inventario: todo el material se considera disponible)
    free = client.post("/me/workouts/start-free", json={"exercise_ids": [exid(db, "barbell-bench-press")]}, headers=h)
    assert free.status_code == 201, free.text
    el = free.json()["exercises"][0]
    sw = client.post("/me/workouts/current/swap-options", json={"exercise_log_id": el["id"]}, headers=h)
    assert sw.status_code == 200 and sw.json()["options"] and not sw.json()["equipment_incident"]
    client.post(f"/me/workouts/{free.json()['id']}/abandon", headers=h)
    # importación de historial
    csv = "Fecha,Ejercicio,Peso,Repeticiones\n2026-03-01,Bench Press (Barbell),60,8\n"
    up = client.post("/me/history/import", files={"file": ("h.csv", io.BytesIO(csv.encode()), "text/csv")}, headers=h)
    assert up.status_code == 200 and up.json()["sets_imported"] == 1
    # recuperación diaria (wellness) disponible en el plan personal
    chk = client.put("/me/recovery", json={"sleep_hours": 7.5, "sleep_quality": 4, "soreness": 2, "stress": 2, "energy": 4}, headers=h)
    assert chk.status_code == 200, chk.text


def test_personal_spaces_are_isolated_and_invisible(client, auth, db, make_gym, make_user):
    a_me, ha = register(client, auth, "a@example.com")
    b_me, hb = register(client, auth, "b@example.com")
    assert a_me["gym_id"] != b_me["gym_id"]
    for h in (ha, hb):
        client.put("/me/sport-profile", json=PROFILE, headers=h)
    plan_a = client.post("/me/workout-plans/generate", headers=ha).json()
    log_a = client.post("/me/workouts/start", json={"session_id": plan_a["sessions"][0]["id"]}, headers=ha).json()
    # B no ve nada de A
    assert client.get(f"/me/workouts/{log_a['id']}", headers=hb).status_code == 404
    assert client.get("/me/workouts", headers=hb).json() == []
    assert client.get(f"/workout-plans/{plan_a['id']}", headers=hb).status_code == 404
    assert client.get(f"/gyms/{a_me['gym_id']}", headers=hb).status_code == 404
    # no aparecen en el catálogo público de gimnasios ni en el listado de superadmin
    real = make_gym("gym-real", "Gimnasio Real")
    root = make_user("root@example.com", Role.SUPERADMIN)
    hr = auth(root.email)
    assert [g["id"] for g in client.get("/gyms", headers=hr).json()] == [str(real.id)]
    c_me, hc = register(client, auth, "c@example.com", account_type="gym")
    assert [g["id"] for g in client.get("/onboarding/gyms", headers=hc).json()] == [str(real.id)]
    # no hay gestión de gimnasio para una cuenta personal
    assert client.get("/members", headers=ha).status_code == 403
    assert client.get("/classes", headers=ha).json() == []          # solo lectura de su propio tenant: vacío


def test_cannot_activate_when_already_in_a_gym_or_not_a_member(client, auth, make_gym, make_user):
    gym = make_gym()
    make_user("socio@example.com", Role.MEMBER, gym)
    make_user("admin@example.com", Role.ADMIN, gym)
    assert client.post("/me/personal/activate", headers=auth("socio@example.com")).status_code == 409
    assert client.post("/me/personal/activate", headers=auth("admin@example.com")).status_code == 403


def test_activation_discards_an_abandoned_gym_join_attempt(client, auth, db, make_gym):
    from app.models import User
    gym = make_gym()
    _, h = register(client, auth, account_type="gym")
    user = db.scalar(select(User).where(User.email == "yo@example.com"))
    db.add(Member(gym_id=gym.id, user_id=user.id, first_name="Yo", last_name="Solo", status="inactive", access_code="abandonado-1"))
    db.commit()
    r = client.post("/me/personal/activate", headers=h)
    assert r.status_code == 201 and r.json()["account_type"] == "personal"
    live = list(db.scalars(select(Member).where(Member.user_id == user.id, Member.deleted_at.is_(None))))
    assert len(live) == 1 and live[0].gym_id == uuid_of(r.json()["gym_id"]) and live[0].status == "active"


def uuid_of(s):
    import uuid
    return uuid.UUID(s)


def test_personal_user_can_start_joining_a_gym_but_staff_cannot(client, auth, make_gym, make_user):
    """Antes era una limitación («aún no»); ahora quien entrena por su cuenta puede unirse y se lleva su historial
    (ver test_onboarding.py). El personal de un gimnasio sigue sin poder usar este flujo."""
    gym = make_gym()
    ha = auth(make_user("admin@example.com", Role.ADMIN, gym).email)
    plan = client.post("/plans", json={"name": "Mensual", "price_cents": 3000, "duration_days": 30}, headers=ha).json()
    _, h = register(client, auth)
    r = client.post("/onboarding/join", json={"gym_id": str(gym.id), "plan_id": plan["id"]}, headers=h)
    assert r.status_code == 201
    assert client.post("/onboarding/join", json={"gym_id": str(gym.id), "plan_id": plan["id"]}, headers=ha).status_code == 403
