"""Calentamiento y cardio en la rutina y en la pantalla de entrenamiento."""
from tests.test_personal import register
from tests.test_tracking import PROFILE


def _plan(client, h, **over):
    assert client.put("/me/sport-profile", json={**PROFILE, **over}, headers=h).status_code == 200
    r = client.post("/me/workout-plans/generate", headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def test_cada_sesion_trae_calentamiento_y_el_cardio_no_pasa_del_tiempo_pedido(client, auth):
    _, h = register(client, auth)
    plan = _plan(client, h, goal="reconditioning", experience_level="beginner", session_minutes=90, limitations=[])
    for s in plan["sessions"]:
        assert s["warmup"][-1]["name"] == "Series de aproximación"
        assert s["cardio"] and s["cardio"]["intensity"] == "suave"
        assert s["est_minutes"] + s["cardio"]["minutes"] <= 90
    log = client.post("/me/workouts/start", json={"session_id": plan["sessions"][0]["id"]}, headers=h).json()
    assert (log["warmup"], log["cardio"]) == (plan["sessions"][0]["warmup"], plan["sessions"][0]["cardio"])


def test_una_limitacion_nueva_en_el_perfil_tambien_protege_una_rutina_ya_creada(client, auth):
    _, h = register(client, auth)
    base = {"goal": "reconditioning", "experience_level": "beginner", "session_minutes": 90}
    plan = _plan(client, h, **base, limitations=[])
    assert "Bicicleta estática" in plan["sessions"][0]["cardio"]["options"]
    assert client.put("/me/sport-profile", json={**PROFILE, **base, "limitations": ["knee"]}, headers=h).status_code == 200
    s = client.get(f"/workout-plans/{plan['id']}", headers=h).json()["sessions"][0]
    assert "Bicicleta estática" not in s["cardio"]["options"]
    assert all(m["name"] not in ("Bicicleta estática", "Sentadillas sin peso") for m in s["warmup"])


def test_con_aviso_medico_en_las_notas_no_se_propone_cardio(client, auth):
    _, h = register(client, auth)
    plan = _plan(client, h, session_minutes=90, goal="reconditioning", limitations_note="Tengo una arritmia")
    assert all(s["cardio"] is None and s["warmup"] for s in plan["sessions"])
