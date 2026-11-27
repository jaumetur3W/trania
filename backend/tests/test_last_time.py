"""El runner se acuerda de la última vez que se hizo cada ejercicio (peso y repeticiones) y explica de dónde sale cada ejercicio."""
from tests.test_personal import register
from tests.test_tracking import PROFILE


def _plan(client, h):
    assert client.put("/me/sport-profile", json=PROFILE, headers=h).status_code == 200
    return client.post("/me/workout-plans/generate", headers=h).json()


def _start(client, h, plan, i=0):
    return client.post("/me/workouts/start", json={"session_id": plan["sessions"][i]["id"]}, headers=h).json()


def _set(client, h, log, el, reps, kg, rir=2):
    r = client.post(f"/me/workouts/{log['id']}/exercises/{el['id']}/sets", json={"reps": reps, "weight_kg": kg, "rir": rir}, headers=h)
    assert r.status_code == 201, r.text


def _next(client, h, log):
    return client.get(f"/me/workouts/{log['id']}", headers=h).json()["exercises"][0]


def test_tras_terminar_la_sesion_recuerda_peso_y_repeticiones(client, auth):
    _, h = register(client, auth)
    plan = _plan(client, h)
    log = _start(client, h, plan)
    el = log["exercises"][0]
    for reps, kg in ((10, 42.5), (9, 42.5), (8, 40)):
        _set(client, h, log, el, reps, kg)
    assert client.post(f"/me/workouts/{log['id']}/finish", json={"feeling": 4}, headers=h).status_code == 200

    nxt = _next(client, h, _start(client, h, plan))
    assert [(s["reps"], s["weight_kg"]) for s in nxt["last_session"]["sets"]] == [(10, 42.5), (9, 42.5), (8, 40.0)]
    assert nxt["suggested_weight_kg"] == 42.5


def test_una_sesion_abandonada_con_series_tambien_se_recuerda(client, auth):
    """Si registró series y no pulsó «Terminar» (la dejó o la abandonó), la próxima vez debe acordarse igualmente."""
    _, h = register(client, auth)
    plan = _plan(client, h)
    log = _start(client, h, plan)
    el = log["exercises"][0]
    _set(client, h, log, el, 8, 50)
    assert client.post(f"/me/workouts/{log['id']}/abandon", headers=h).status_code == 200

    nxt = _next(client, h, _start(client, h, plan))
    assert nxt["last_session"] and [(s["reps"], s["weight_kg"]) for s in nxt["last_session"]["sets"]] == [(8, 50.0)]
    assert nxt["suggested_weight_kg"] == 50.0


def test_el_calentamiento_y_las_sesiones_sin_series_no_cuentan(client, auth):
    _, h = register(client, auth)
    plan = _plan(client, h)
    log = _start(client, h, plan)
    el = log["exercises"][0]
    client.post(f"/me/workouts/{log['id']}/exercises/{el['id']}/sets", json={"reps": 10, "weight_kg": 20, "is_warmup": True}, headers=h)
    client.post(f"/me/workouts/{log['id']}/abandon", headers=h)
    nxt = _next(client, h, _start(client, h, plan))
    assert nxt["last_session"] is None and nxt["suggested_weight_kg"] is None    # solo había calentamiento


def test_lo_mas_reciente_manda_sobre_lo_antiguo(client, auth):
    _, h = register(client, auth)
    plan = _plan(client, h)
    for kg in (40, 45):
        log = _start(client, h, plan)
        _set(client, h, log, log["exercises"][0], 8, kg)
        client.post(f"/me/workouts/{log['id']}/finish", json={"feeling": 3}, headers=h)
    nxt = _next(client, h, _start(client, h, plan))
    assert nxt["last_session"]["sets"][0]["weight_kg"] == 45.0


def test_cada_ejercicio_trae_su_papel_y_el_motivo_del_generador_sin_identificadores(client, auth):
    _, h = register(client, auth)
    plan = _plan(client, h)
    exs = _start(client, h, plan)["exercises"]
    assert exs[0]["role"] == "main" and exs[0]["justification"]
    assert {e["role"] for e in exs} <= {"main", "secondary", "accessory"}
    assert not any("_" in (e["justification"] or "") for e in exs)                # nada de horizontal_push, lower_back…


def test_un_entrenamiento_libre_no_tiene_papel_ni_motivo(client, auth):
    _, h = register(client, auth)
    _plan(client, h)
    free = client.post("/me/workouts/free", headers=h)
    assert free.status_code in (200, 201), free.text
    log = free.json()
    cat = client.get("/exercises", headers=h).json()
    r = client.post(f"/me/workouts/{log['id']}/exercises", json={"exercise_id": cat[0]["id"]}, headers=h)
    assert r.status_code in (200, 201), r.text
    ex = client.get(f"/me/workouts/{log['id']}", headers=h).json()["exercises"][0]
    assert ex["role"] is None and ex["justification"] is None
