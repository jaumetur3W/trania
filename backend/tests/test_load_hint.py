"""Al llegar al objetivo de repeticiones, la API sugiere más peso para la siguiente serie (solo una pista)."""
from tests.test_personal import register
from tests.test_tracking import PROFILE


def _start(client, h):
    assert client.put("/me/sport-profile", json=PROFILE, headers=h).status_code == 200
    plan = client.post("/me/workout-plans/generate", headers=h).json()
    log = client.post("/me/workouts/start", json={"session_id": plan["sessions"][0]["id"]}, headers=h).json()
    # un ejercicio con carga externa: en los de peso corporal no hay "subir kilos" (se progresa en repeticiones)
    for el in log["exercises"]:
        equipment = client.get(f"/exercises/{el['exercise_id']}", headers=h).json()["equipment"]
        if equipment != ["bodyweight"]:
            return log, el
    raise AssertionError("la sesión de prueba no tiene ningún ejercicio con carga")


def _add(client, h, log, el, **body):
    r = client.post(f"/me/workouts/{log['id']}/exercises/{el['id']}/sets", json=body, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def test_al_llegar_al_tope_del_rango_sugiere_subir_la_carga(client, auth):
    _, h = register(client, auth)
    log, el = _start(client, h)
    top = el["reps_max"]

    s = _add(client, h, log, el, reps=top, weight_kg=40, rir=el["rir_target"])
    hint = s["next_load_hint"]
    assert hint and hint["from_kg"] == 40 and hint["to_kg"] > 40
    assert hint["reps_min"] == el["reps_min"] and hint["reps_max"] == top and str(hint["to_kg"]).rstrip("0").rstrip(".") in hint["message"]


def test_sin_pista_si_no_llega_al_tope_o_es_calentamiento_o_fue_demasiado_duro(client, auth):
    _, h = register(client, auth)
    log, el = _start(client, h)
    top = el["reps_max"]

    assert _add(client, h, log, el, reps=top - 1, weight_kg=40, rir=2)["next_load_hint"] is None
    assert _add(client, h, log, el, reps=top, weight_kg=40, is_warmup=True)["next_load_hint"] is None
    assert _add(client, h, log, el, reps=top, weight_kg=40, rir=0)["next_load_hint"] is None   # al fallo: consolidar


def test_la_pista_no_cambia_nada_guardado_y_editar_la_serie_la_recalcula(client, auth):
    _, h = register(client, auth)
    log, el = _start(client, h)
    top = el["reps_max"]

    s = _add(client, h, log, el, reps=top - 2, weight_kg=40, rir=2)
    assert s["next_load_hint"] is None
    # corregir la serie para que llegue al tope: ahora sí hay pista, y la serie guardada sigue siendo la que se editó
    r = client.patch(f"/me/workouts/{log['id']}/sets/{s['id']}", json={"reps": top}, headers=h)
    assert r.status_code == 200 and r.json()["next_load_hint"]["to_kg"] > 40
    got = next(x for x in client.get(f"/me/workouts/{log['id']}", headers=h).json()["exercises"] if x["id"] == el["id"])
    assert [(x["reps"], x["weight_kg"]) for x in got["sets"]] == [(top, 40)]
    assert got["suggested_weight_kg"] in (None, 0, 40) or got["suggested_weight_kg"] <= 40     # nada se aplica solo
