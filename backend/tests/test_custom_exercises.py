"""Ejercicios que crea un socio: privados hasta que el SUPERADMIN los revisa y los publica en el catálogo general."""
import uuid

from sqlalchemy import select

from app.core.permissions import Role
from app.models import Exercise, Member
from app.modules.training.service import visible_exercises
from tests.test_personal import register
from tests.test_personal_join_gym import _gym_with_plan
from tests.test_plan_edit import _lines, _plan, _put

NEW = {"name": "Press Zottman en banco", "primary_muscle": "biceps", "equipment": ["dumbbell", "bench"],
       "exercise_type": "isolation", "description": "Con giro de muñeca al bajar"}
FULL = {**NEW, "movement_pattern": "elbow_flexion", "difficulty": 2, "joint_stress": ["wrist"], "secondary_muscles": []}


def _create(client, h, **over):
    return client.post("/me/exercises", json={**NEW, **over}, headers=h)


def _names(client, h):
    return {e["name"] for e in client.get("/exercises?limit=300", headers=h).json()}


def _root(make_user, auth):
    make_user("root-ce@example.com", Role.SUPERADMIN)
    return auth("root-ce@example.com")


def test_se_crea_y_se_anade_a_la_rutina(client, auth):
    _, h = register(client, auth)
    plan = _plan(client, h)
    r = _create(client, h, name="  Press   Zottman en banco ")
    assert r.status_code == 201, r.text
    ex = r.json()
    assert ex["name"] == NEW["name"] and ex["is_custom"] is True and ex["review_status"] == "pending"
    s = plan["sessions"][0]
    lines = [*_lines(s), {"exercise_id": ex["id"], "sets": 3, "reps_min": 8, "reps_max": 12}]
    r = _put(client, h, plan, s, {"exercises": lines})
    assert r.status_code == 200, r.text
    assert r.json()["sessions"][0]["exercises"][-1]["exercise_name"] == NEW["name"]


def test_es_privado_ni_otros_socios_ni_el_gimnasio_ni_el_generador_lo_ven(client, auth, db, world, make_user):
    db.add(Member(gym_id=world.a.id, user_id=world.users["member"].id, first_name="A", last_name="B",
                  email="member-a@example.com", status="active", access_code="ce-a"))
    other = make_user("member-a2@example.com", Role.MEMBER, world.a)
    db.add(Member(gym_id=world.a.id, user_id=other.id, first_name="C", last_name="D", email=other.email,
                  status="active", access_code="ce-a2"))
    db.commit()
    mine, theirs = world.h["member"], auth(other.email)
    ex_id = _create(client, mine).json()["id"]
    assert NEW["name"] in _names(client, mine)
    for h in (theirs, world.h["admin"], world.h["trainer"], world.h["admin_b"]):
        assert NEW["name"] not in _names(client, h)
        assert client.get(f"/exercises/{ex_id}", headers=h).status_code == 404
    assert client.patch(f"/exercises/{ex_id}", json={"name": "Otro"}, headers=world.h["admin"]).status_code == 404
    assert client.delete(f"/exercises/{ex_id}", headers=world.h["admin"]).status_code == 404
    # sin socio explícito (generador, sustituciones, Smart Swap) no entra ningún ejercicio privado
    assert uuid.UUID(ex_id) not in {e.id for e in db.scalars(visible_exercises(world.a.id))}


def test_no_duplica_y_valida(client, auth):
    _, h = register(client, auth)
    assert _create(client, h).status_code == 201
    assert _create(client, h, name=NEW["name"].upper()).status_code == 409
    existing = client.get("/exercises", headers=h).json()[0]["name"]
    assert _create(client, h, name=existing.lower()).status_code == 409
    assert _create(client, h, name="Otro", primary_muscle="nariz").status_code == 422
    assert _create(client, h, name="   ").status_code == 422
    assert _create(client, h, name="Otro", difficulty=1).status_code == 422


def test_solo_el_superadmin_revisa_y_no_ve_quien_lo_creo(client, auth, world, make_user):
    _, h = register(client, auth)
    ex_id = _create(client, h).json()["id"]
    for who in ("admin", "trainer", "member"):
        assert client.get("/platform/exercise-proposals", headers=world.h[who]).status_code == 403
        assert client.post(f"/platform/exercise-proposals/{ex_id}/reject", headers=world.h[who]).status_code == 403
    rows = client.get("/platform/exercise-proposals", headers=world.h["root"]).json()
    assert [r["id"] for r in rows] == [ex_id] and rows[0]["same_name_count"] == 1
    assert not {"owner_member_id", "gym_id"} & rows[0].keys()


def test_aprobar_lo_publica_en_el_catalogo_sin_autor_y_sin_duplicarlo(client, auth, db, make_user):
    _, h = register(client, auth)
    _, h2 = register(client, auth, email="otra@example.com")
    ex_id = _create(client, h).json()["id"]
    dup_id = _create(client, h2).json()["id"]
    root = _root(make_user, auth)
    assert {r["same_name_count"] for r in client.get("/platform/exercise-proposals", headers=root).json()} == {2}
    r = client.post(f"/platform/exercise-proposals/{ex_id}/approve", json=FULL, headers=root)
    assert r.status_code == 200, r.text
    ex = db.scalar(select(Exercise).where(Exercise.id == uuid.UUID(ex_id)))
    assert (ex.gym_id, ex.owner_member_id, ex.review_status, ex.joint_stress) == (None, None, "approved", ["wrist"])
    assert ex.slug == "press-zottman-en-banco"
    _, h3 = register(client, auth, email="nueva@example.com")
    assert NEW["name"] in _names(client, h3)
    assert [e["id"] for e in client.get("/exercises?limit=300", headers=h).json() if e["name"] == NEW["name"]] == [ex_id]
    # la repetida no puede publicarse dos veces; se rechaza y su creador la conserva
    assert client.post(f"/platform/exercise-proposals/{dup_id}/approve", json=FULL, headers=root).status_code == 409
    assert client.post(f"/platform/exercise-proposals/{dup_id}/reject", headers=root).status_code == 200
    assert client.post(f"/platform/exercise-proposals/{dup_id}/reject", headers=root).status_code == 409
    assert client.get(f"/exercises/{dup_id}", headers=h2).json()["review_status"] == "rejected"
    assert client.get("/platform/exercise-proposals", headers=root).json() == []


def test_baja_de_la_cuenta_borra_el_texto_libre_y_retira_la_propuesta(client, auth, db):
    _, h = register(client, auth)
    ex_id = uuid.UUID(_create(client, h).json()["id"])
    assert client.post("/me/anonymize", headers=h).status_code == 200
    ex = db.get(Exercise, ex_id)
    assert ex.description is None and ex.review_status == "rejected" and ex.owner_member_id is not None


def test_al_unirse_a_un_gimnasio_se_lleva_sus_ejercicios(client, auth, make_gym, make_user, db):
    gym, gym_plan, ha = _gym_with_plan(make_gym, make_user, auth, client)
    _, h = register(client, auth)
    ex_id = _create(client, h).json()["id"]
    co = client.post("/onboarding/join", json={"gym_id": str(gym.id), "plan_id": gym_plan["id"]}, headers=h).json()
    assert client.post(f"/me/checkout/{co['id']}/simulate", headers=h).json()["status"] == "completed"
    assert str(db.get(Exercise, uuid.UUID(ex_id)).gym_id) == str(gym.id)
    assert NEW["name"] in _names(client, h) and NEW["name"] not in _names(client, ha)
