"""Un usuario «libre» (espacio personal) se une a un gimnasio sin perder su historial."""
from sqlalchemy import func, select

from app.core.db import Base
from app.core.permissions import Role
from app.models import Gym, Member, Membership, WorkoutLog, WorkoutPlan
from app.modules.personal.service import KEPT_TABLES, MOVED_TABLES
from tests.test_personal import register
from tests.test_tracking import PROFILE


def _gym_with_plan(make_gym, make_user, auth, client, tier="pro"):
    gym = make_gym(f"gym-{tier}", f"Gimnasio {tier}", plan_tier=tier, city="Madrid")
    make_user(f"admin-{tier}@example.com", Role.ADMIN, gym)
    ha = auth(f"admin-{tier}@example.com")
    plan = client.post("/plans", json={"name": "Mensual", "price_cents": 3000, "duration_days": 30}, headers=ha).json()
    return gym, plan, ha


def _train_once(client, h):
    """Perfil, rutina y una sesión completada en el espacio personal."""
    assert client.put("/me/sport-profile", json=PROFILE, headers=h).status_code == 200
    plan = client.post("/me/workout-plans/generate", headers=h).json()
    log = client.post("/me/workouts/start", json={"session_id": plan["sessions"][0]["id"]}, headers=h).json()
    for ex in log["exercises"]:
        client.post(f"/me/workouts/{log['id']}/exercises/{ex['id']}/sets", json={"reps": 8, "weight_kg": 40, "rir": 2}, headers=h)
    assert client.post(f"/me/workouts/{log['id']}/finish", json={"feeling": 4}, headers=h).json()["status"] == "completed"
    return plan


def test_el_usuario_libre_se_une_a_un_gimnasio_y_conserva_su_historial(client, auth, make_gym, make_user, db):
    gym, gym_plan, ha = _gym_with_plan(make_gym, make_user, auth, client)
    me, h = register(client, auth)
    personal_gym_id = me["gym_id"]
    old_plan = _train_once(client, h)
    member_id = db.scalar(select(Member.id).where(Member.gym_id == personal_gym_id))

    cards = client.get("/onboarding/gyms", headers=h).json()
    assert [(g["name"], g["city"], g["training_included"]) for g in cards] == [("Gimnasio pro", "Madrid", True)]
    assert client.get(f"/onboarding/gyms/{gym.id}/plans", headers=h).status_code == 200

    co = client.post("/onboarding/join", json={"gym_id": str(gym.id), "plan_id": gym_plan["id"]}, headers=h)
    assert co.status_code == 201, co.text
    # mientras no pague sigue en su espacio personal con todo intacto
    assert client.get("/auth/me", headers=h).json()["account_type"] == "personal"
    assert client.get(f"/workout-plans/{old_plan['id']}", headers=h).status_code == 200

    assert client.post(f"/me/checkout/{co.json()['id']}/simulate", headers=h).json()["status"] == "completed"

    now = client.get("/auth/me", headers=h).json()
    assert now["gym_id"] == str(gym.id) and now["account_type"] == "gym" and now["gym_name"] == "Gimnasio pro"
    # mismo socio (misma ficha, mismo código), ahora activo en el gimnasio y con su membresía
    db.expire_all()
    member = db.get(Member, member_id)
    assert str(member.gym_id) == str(gym.id) and member.status == "active" and member.user_id is not None
    assert db.scalar(select(func.count(Membership.id)).where(Membership.member_id == member_id, Membership.gym_id == gym.id)) == 1
    # el historial viaja con él: rutina, sesiones y entrenamientos pasan a ser del gimnasio
    plan_row = db.get(WorkoutPlan, old_plan["id"])
    assert str(plan_row.gym_id) == str(gym.id)
    assert db.scalar(select(func.count(WorkoutLog.id)).where(WorkoutLog.member_id == member_id, WorkoutLog.gym_id == gym.id)) == 1
    assert client.get(f"/workout-plans/{old_plan['id']}", headers=h).json()["sessions"]
    assert [w["status"] for w in client.get("/me/workouts", headers=h).json()] == ["completed"]
    assert client.get("/me/qr", headers=h).json()["access_code"]            # ya tiene QR de acceso
    # el espacio personal queda vacío e inactivo, y el gimnasio ve al nuevo socio
    assert db.get(Gym, personal_gym_id).is_active is False
    assert db.scalar(select(func.count(Member.id)).where(Member.gym_id == personal_gym_id)) == 0
    assert str(member_id) in {m["id"] for m in client.get("/members", headers=ha).json()}
    # ya es socio de un gimnasio, pero puede seguir viendo el catálogo para unirse a otro (una cuenta, varios gimnasios)
    assert [g["already_member"] for g in client.get("/onboarding/gyms", headers=h).json()] == [True]


def test_si_el_pago_se_rechaza_no_se_mueve_nada(client, auth, make_gym, make_user, db):
    gym, gym_plan, _ = _gym_with_plan(make_gym, make_user, auth, client)
    me, h = register(client, auth)
    old_plan = _train_once(client, h)
    co = client.post("/onboarding/join", json={"gym_id": str(gym.id), "plan_id": gym_plan["id"]}, headers=h).json()
    client.post(f"/me/checkout/{co['id']}/simulate?approve=false", headers=h)

    again = client.get("/auth/me", headers=h).json()
    assert again["gym_id"] == me["gym_id"] and again["account_type"] == "personal"
    db.expire_all()
    assert str(db.get(WorkoutPlan, old_plan["id"]).gym_id) == me["gym_id"]
    assert db.get(Gym, me["gym_id"]).is_active is True
    assert client.get(f"/workout-plans/{old_plan['id']}", headers=h).status_code == 200


def test_unirse_a_un_gimnasio_free_avisa_de_que_no_incluye_rutinas(client, auth, make_gym, make_user):
    _gym_with_plan(make_gym, make_user, auth, client, tier="free")
    _, h = register(client, auth)
    assert [g["training_included"] for g in client.get("/onboarding/gyms", headers=h).json()] == [False]


def test_un_socio_de_gimnasio_puede_ver_el_catalogo_pero_el_personal_no(client, make_gym, make_user, auth):
    """Una cuenta puede estar en varios gimnasios (ver test_multi_gym.py): el catálogo sigue cerrado al staff."""
    gym = make_gym()
    make_user("socio@example.com", Role.MEMBER, gym)
    make_user("admin@example.com", Role.ADMIN, gym)
    assert client.get("/onboarding/gyms", headers=auth("socio@example.com")).status_code == 200
    assert client.get("/onboarding/gyms", headers=auth("admin@example.com")).status_code == 403


def test_cada_tabla_con_gym_id_esta_clasificada_para_el_traspaso():
    """Si se añade una tabla con `gym_id`, hay que decidir si viaja con el socio (MOVED) o se queda (KEPT)."""
    tenant_tables = {t.name for t in Base.metadata.sorted_tables if "gym_id" in t.c}
    assert tenant_tables - MOVED_TABLES - KEPT_TABLES == set(), "tabla nueva sin clasificar en personal/service.py"
    assert (MOVED_TABLES | KEPT_TABLES) - tenant_tables == set(), "nombre de tabla inexistente en las listas"
    assert not (MOVED_TABLES & KEPT_TABLES)
