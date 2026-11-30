"""Editar una sesión de la rutina: ejercicios, series, repeticiones y día de la semana."""
import uuid

from sqlalchemy import select
from trania_engines.timing import estimate_minutes

from app.models import SetLog, WorkoutExercise, WorkoutSession
from tests.test_personal import register
from tests.test_tracking import PROFILE


def _plan(client, h):
    assert client.put("/me/sport-profile", json=PROFILE, headers=h).status_code == 200
    r = client.post("/me/workout-plans/generate", headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def _lines(session, **over):
    return [{"id": e["id"], "sets": e["sets"], "reps_min": e["reps_min"], "reps_max": e["reps_max"], **over} for e in session["exercises"]]


def _put(client, h, plan, session, body):
    return client.put(f"/workout-plans/{plan['id']}/sessions/{session['id']}", json=body, headers=h)


def _unused_exercise(client, h, session):
    used = {e["exercise_id"] for e in session["exercises"]}
    cat = client.get("/exercises", headers=h).json()
    return next(x for x in cat if x["id"] not in used and x["exercise_type"] == "isolation")


def test_cambia_series_repeticiones_y_dia(client, auth):
    _, h = register(client, auth)
    plan = _plan(client, h)
    s = plan["sessions"][0]
    lines = _lines(s)
    lines[0].update(sets=5, reps_min=3, reps_max=5)
    r = _put(client, h, plan, s, {"weekday": 6, "exercises": lines})
    assert r.status_code == 200, r.text
    got = next(x for x in r.json()["sessions"] if x["id"] == s["id"])
    assert got["weekday"] == 6
    assert (got["exercises"][0]["sets"], got["exercises"][0]["reps_min"], got["exercises"][0]["reps_max"]) == (5, 3, 5)
    # lo que no se toca se conserva (papel, descanso, RIR)
    assert got["exercises"][0]["role"] == s["exercises"][0]["role"] and got["exercises"][0]["rest_seconds"] == s["exercises"][0]["rest_seconds"]


def test_quitar_reordenar_y_anadir_recalcula_duracion_y_series_semanales(client, auth, db):
    _, h = register(client, auth)
    plan = _plan(client, h)
    s = plan["sessions"][0]
    new = _unused_exercise(client, h, s)
    lines = list(reversed(_lines(s)))[:-1]            # invertido y sin el último (el primero original)
    lines.append({"exercise_id": new["id"], "sets": 4, "reps_min": 10, "reps_max": 12})
    r = _put(client, h, plan, s, {"exercises": lines})
    assert r.status_code == 200, r.text
    body = r.json()
    got = next(x for x in body["sessions"] if x["id"] == s["id"])
    names = [e["exercise_name"] for e in got["exercises"]]
    assert names[-1] == new["name"] and s["exercises"][0]["exercise_name"] not in names
    assert [e["position"] for e in got["exercises"]] == list(range(1, len(names) + 1))
    assert got["exercises"][-1]["role"] == "accessory"                                  # el añadido es accesorio
    assert got["exercises"][-1]["rest_seconds"] % 15 == 0 and 45 <= got["exercises"][-1]["rest_seconds"] <= 240
    # duración y músculos recalculados y GUARDADOS (no solo mostrados): coinciden con la fórmula sobre los ejercicios nuevos
    stored = db.get(WorkoutSession, uuid.UUID(s["id"]))
    db.refresh(stored)
    assert stored.est_minutes == estimate_minutes((e["sets"], e["reps_min"], e["reps_max"], e["rest_seconds"]) for e in got["exercises"])
    assert stored.est_minutes % 5 == 0 and got["est_minutes"] == stored.est_minutes
    assert new["primary_muscle"] in got["focus"] and new["primary_muscle"] in stored.focus
    assert body["weekly_sets"][new["primary_muscle"]] >= 4
    assert body["weekly_sets"] != plan["weekly_sets"]      # reparto por músculo (el total puede coincidir)


def test_dia_ocupado_intercambia_las_sesiones(client, auth):
    _, h = register(client, auth)
    plan = _plan(client, h)
    a, b = plan["sessions"][0], plan["sessions"][1]
    assert a["weekday"] is not None and b["weekday"] is not None
    r = _put(client, h, plan, a, {"weekday": b["weekday"], "exercises": _lines(a)})
    assert r.status_code == 200
    days = {x["id"]: x["weekday"] for x in r.json()["sessions"]}
    assert days[a["id"]] == b["weekday"] and days[b["id"]] == a["weekday"]
    # «sin día fijo» también se puede
    r = _put(client, h, plan, a, {"weekday": None, "exercises": _lines(a)})
    assert {x["id"]: x["weekday"] for x in r.json()["sessions"]}[a["id"]] is None


def test_sin_weekday_no_cambia_el_dia(client, auth):
    _, h = register(client, auth)
    plan = _plan(client, h)
    s = plan["sessions"][0]
    r = _put(client, h, plan, s, {"exercises": _lines(s)})
    assert next(x for x in r.json()["sessions"] if x["id"] == s["id"])["weekday"] == s["weekday"]


def test_conservar_un_ejercicio_mantiene_su_historial(client, auth, db):
    _, h = register(client, auth)
    plan = _plan(client, h)
    s = plan["sessions"][0]
    log = client.post("/me/workouts/start", json={"session_id": s["id"]}, headers=h).json()
    el = log["exercises"][0]
    assert client.post(f"/me/workouts/{log['id']}/exercises/{el['id']}/sets",
                       json={"reps": 8, "weight_kg": 40, "rir": 2}, headers=h).status_code == 201
    client.post(f"/me/workouts/{log['id']}/abandon", headers=h)
    before = db.scalars(select(WorkoutExercise.id).where(WorkoutExercise.session_id == s["id"])).all()
    assert _put(client, h, plan, s, {"exercises": _lines(s, sets=4)}).status_code == 200
    after = db.scalars(select(WorkoutExercise.id).where(WorkoutExercise.session_id == s["id"])).all()
    assert set(before) == {uuid.UUID(e["id"]) for e in s["exercises"]} == set(after)   # mismas filas, actualizadas
    assert db.scalars(select(SetLog)).all()                                                              # el registro sigue ahí


def test_validaciones(client, auth):
    _, h = register(client, auth)
    plan = _plan(client, h)
    s, other = plan["sessions"][0], plan["sessions"][1]
    ok = _lines(s)
    assert _put(client, h, plan, s, {"exercises": []}).status_code == 422                                        # al menos uno
    assert _put(client, h, plan, s, {"exercises": _lines(s, sets=0)}).status_code == 422
    assert _put(client, h, plan, s, {"exercises": _lines(s, sets=11)}).status_code == 422
    assert _put(client, h, plan, s, {"exercises": _lines(s, reps_min=12, reps_max=8)}).status_code == 422
    assert _put(client, h, plan, s, {"weekday": 7, "exercises": ok}).status_code == 422
    # un ejercicio de OTRA sesión
    assert _put(client, h, plan, s, {"exercises": [*ok, {"id": other["exercises"][0]["id"], "sets": 3, "reps_min": 8, "reps_max": 10}]}).status_code == 422
    # repetido, y uno que no existe
    dup = {"exercise_id": s["exercises"][0]["exercise_id"], "sets": 3, "reps_min": 8, "reps_max": 10}
    assert _put(client, h, plan, s, {"exercises": [*ok, dup]}).status_code == 422
    ghost = {"exercise_id": "00000000-0000-0000-0000-000000000000", "sets": 3, "reps_min": 8, "reps_max": 10}
    assert _put(client, h, plan, s, {"exercises": [*ok, ghost]}).status_code == 422
    # sesión que no es de esta rutina
    assert client.put(f"/workout-plans/{plan['id']}/sessions/00000000-0000-0000-0000-000000000000", json={"exercises": ok}, headers=h).status_code == 404


def test_rutina_archivada_y_ajena(client, auth):
    _, h = register(client, auth)
    plan = _plan(client, h)
    s = plan["sessions"][0]
    _, h2 = register(client, auth, email="otra@example.com")
    assert _put(client, h2, plan, s, {"exercises": _lines(s)}).status_code == 404            # no se revela la rutina de otra persona
    assert client.post(f"/workout-plans/{plan['id']}/archive", headers=h).status_code in (200, 403)
    client.post("/me/workout-plans/generate", headers=h)                                     # archiva la anterior
    assert _put(client, h, plan, s, {"exercises": _lines(s)}).status_code == 409
