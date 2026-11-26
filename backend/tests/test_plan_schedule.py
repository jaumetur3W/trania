"""Días de la semana de una rutina: valores por defecto al generar y enlace manual sesión <-> día."""
from app.core.permissions import Role

PROFILE = {
    "goal": "hypertrophy", "experience_level": "intermediate", "days_per_week": 3, "session_minutes": 60,
    "equipment": ["barbell", "dumbbell", "machine", "cable", "bench", "rack", "bodyweight"],
    "limitations": [], "limitations_note": None, "height_cm": None, "weight_kg": None,
    "sports_history": None, "health_data_consent": True,
}


def _member(client, make_gym, make_user, auth, email="socio@example.com", slug="gym-pro"):
    gym = make_gym(slug, slug, plan_tier="pro")
    make_user(f"admin-{slug}@example.com", Role.ADMIN, gym)
    ha = auth(f"admin-{slug}@example.com")
    plan = client.post("/plans", json={"name": "Mensual", "price_cents": 3000, "duration_days": 30}, headers=ha).json()
    client.post("/auth/register", json={"accept_terms": True, "email": email, "password": "clave-larga-segura-1", "first_name": "So", "last_name": "Cio"})
    h = auth(email, "clave-larga-segura-1")
    co = client.post("/onboarding/join", json={"gym_id": str(gym.id), "plan_id": plan["id"]}, headers=h).json()
    client.post(f"/me/checkout/{co['id']}/simulate", headers=h)
    assert client.put("/me/sport-profile", json=PROFILE, headers=h).status_code == 200
    return h


def test_la_rutina_nace_con_dias_de_la_semana_repartidos(client, make_gym, make_user, auth):
    h = _member(client, make_gym, make_user, auth)
    plan = client.post("/me/workout-plans/generate", headers=h).json()
    assert [s["weekday"] for s in plan["sessions"]] == [0, 2, 4]      # lunes, miércoles y viernes
    assert client.get(f"/workout-plans/{plan['id']}", headers=h).json()["sessions"][1]["weekday"] == 2


def test_el_socio_enlaza_sus_sesiones_con_otros_dias(client, make_gym, make_user, auth):
    h = _member(client, make_gym, make_user, auth)
    plan = client.post("/me/workout-plans/generate", headers=h).json()
    ids = [s["id"] for s in plan["sessions"]]

    r = client.put(f"/workout-plans/{plan['id']}/schedule", headers=h,
                   json={"sessions": [{"id": ids[0], "weekday": 1}, {"id": ids[1], "weekday": 3}, {"id": ids[2], "weekday": None}]})
    assert r.status_code == 200, r.text
    assert [s["weekday"] for s in r.json()["sessions"]] == [1, 3, None]
    assert [s["weekday"] for s in client.get(f"/workout-plans/{plan['id']}", headers=h).json()["sessions"]] == [1, 3, None]


def test_horario_invalido_se_rechaza(client, make_gym, make_user, auth):
    h = _member(client, make_gym, make_user, auth)
    plan = client.post("/me/workout-plans/generate", headers=h).json()
    ids = [s["id"] for s in plan["sessions"]]
    url = f"/workout-plans/{plan['id']}/schedule"
    # dos sesiones el mismo día
    assert client.put(url, headers=h, json={"sessions": [{"id": ids[0], "weekday": 2}, {"id": ids[1], "weekday": 2}]}).status_code == 422
    # día fuera de 0..6
    assert client.put(url, headers=h, json={"sessions": [{"id": ids[0], "weekday": 7}]}).status_code == 422
    # sesión que no es de esta rutina
    other = "00000000-0000-0000-0000-000000000001"
    assert client.put(url, headers=h, json={"sessions": [{"id": other, "weekday": 1}]}).status_code == 422
    # nada cambió
    assert [s["weekday"] for s in client.get(f"/workout-plans/{plan['id']}", headers=h).json()["sessions"]] == [0, 2, 4]


def test_otro_socio_no_puede_cambiar_mi_horario(client, make_gym, make_user, auth):
    h = _member(client, make_gym, make_user, auth)
    plan = client.post("/me/workout-plans/generate", headers=h).json()
    client.post("/auth/register", json={"accept_terms": True, "email": "otro@example.com", "password": "clave-larga-segura-1", "first_name": "O", "last_name": "Tro"})
    ho = auth("otro@example.com", "clave-larga-segura-1")
    r = client.put(f"/workout-plans/{plan['id']}/schedule", headers=ho, json={"sessions": [{"id": plan["sessions"][0]["id"], "weekday": 5}]})
    assert r.status_code in (403, 404)
