"""Flujo del asistente de configuración del socio (UserOnboardingWizard) contra la API real.

Mismos payloads que envía el frontend: alta -> unirse a un gimnasio -> perfil deportivo -> medidas -> generar rutina.
Regresión: el asistente guardaba las medidas ANTES que el perfil y el servidor respondía 409; y sin catálogo de
ejercicios sembrado (despliegue sin `seed-exercises`) la generación fallaba sin explicar el motivo.
"""
from sqlalchemy import text

from app.core.db import get_engine
from app.core.permissions import Role

# Cuerpos exactos de web/src/pages/UserOnboardingWizard.tsx
MEASUREMENTS = {"weight_kg": 80.0, "waist_cm": 85.0, "hip_cm": 98.0, "neck_cm": 38.0, "body_fat_pct": 16.5}
SPORT_PROFILE = {
    "goal": "hypertrophy", "experience_level": "beginner", "days_per_week": 3, "session_minutes": 60,
    "equipment": ["barbell", "dumbbell", "machine", "cable", "bench", "rack", "bodyweight"],
    "limitations": [], "limitations_note": None, "height_cm": 178.0, "weight_kg": 80.0,
    "sports_history": None, "health_data_consent": True,
}


def _joined_member(client, make_gym, make_user, auth, tier):
    gym = make_gym(f"gym-{tier}", f"Gym {tier}", plan_tier=tier)
    make_user(f"admin-{tier}@example.com", Role.ADMIN, gym)
    ha = auth(f"admin-{tier}@example.com")
    plan = client.post("/plans", json={"name": "Mensual", "price_cents": 3000, "duration_days": 30}, headers=ha).json()
    client.post("/auth/register", json={"accept_terms": True, "email": "socio@example.com", "password": "clave-larga-segura-1",
                                        "first_name": "So", "last_name": "Cio"})
    h = auth("socio@example.com", "clave-larga-segura-1")
    co = client.post("/onboarding/join", json={"gym_id": str(gym.id), "plan_id": plan["id"]}, headers=h).json()
    assert client.post(f"/me/checkout/{co['id']}/simulate", headers=h).json()["status"] == "completed"
    return h


def test_asistente_en_plan_pro_perfil_primero_medidas_despues_y_rutina(client, make_gym, make_user, auth):
    h = _joined_member(client, make_gym, make_user, auth, "pro")
    assert {"wellness", "intelligence"} <= set(client.get("/auth/me", headers=h).json()["gym_plan_features"])

    # El orden antiguo del asistente (medidas primero) es rechazado: el servidor exige perfil + consentimiento antes
    r = client.put("/me/measurements", json=MEASUREMENTS, headers=h)
    assert r.status_code == 409 and "perfil deportivo" in r.json()["detail"]

    # Orden correcto: perfil (con consentimiento) -> medidas -> primera rutina
    assert client.put("/me/sport-profile", json=SPORT_PROFILE, headers=h).status_code == 200
    assert client.put("/me/measurements", json=MEASUREMENTS, headers=h).status_code == 200
    r = client.post("/me/workout-plans/generate", headers=h)
    assert r.status_code == 201, r.text
    plan = r.json()
    assert plan["sessions"] and all(s["exercises"] for s in plan["sessions"]) and len(plan["sessions"]) == 3


def test_asistente_en_plan_solo_perfil_y_rutina_sin_medidas(client, make_gym, make_user, auth):
    h = _joined_member(client, make_gym, make_user, auth, "solo")
    features = set(client.get("/auth/me", headers=h).json()["gym_plan_features"])
    assert "intelligence" in features and "wellness" not in features        # el frontend se basa en esto para omitir el paso
    assert client.put("/me/sport-profile", json=SPORT_PROFILE, headers=h).status_code == 200
    assert client.put("/me/measurements", json=MEASUREMENTS, headers=h).status_code == 403
    assert client.post("/me/workout-plans/generate", headers=h).status_code == 201


def test_asistente_en_plan_free_no_incluye_perfil_ni_rutinas(client, make_gym, make_user, auth):
    h = _joined_member(client, make_gym, make_user, auth, "free")
    features = set(client.get("/auth/me", headers=h).json()["gym_plan_features"])
    assert not ({"intelligence", "wellness"} & features)
    for r in (client.put("/me/measurements", json=MEASUREMENTS, headers=h),
              client.put("/me/sport-profile", json=SPORT_PROFILE, headers=h),
              client.post("/me/workout-plans/generate", headers=h)):
        assert r.status_code == 403 and "plan" in r.json()["detail"].lower()


def test_sin_catalogo_de_ejercicios_el_error_indica_que_falta_cargarlo(client, make_gym, make_user, auth):
    h = _joined_member(client, make_gym, make_user, auth, "pro")
    assert client.put("/me/sport-profile", json=SPORT_PROFILE, headers=h).status_code == 200
    with get_engine().begin() as conn:  # despliegue sin `seed-exercises`
        conn.execute(text("DELETE FROM exercises WHERE gym_id IS NULL"))
    r = client.post("/me/workout-plans/generate", headers=h)
    assert r.status_code == 503 and "seed-exercises" in r.json()["detail"]


def test_duracion_de_cada_sesion_cuenta_repeticiones_y_descansos_en_multiplos_de_5(client, make_gym, make_user, auth):
    from trania_engines.timing import estimate_minutes

    h = _joined_member(client, make_gym, make_user, auth, "pro")
    assert client.put("/me/sport-profile", json=SPORT_PROFILE, headers=h).status_code == 200
    plan = client.post("/me/workout-plans/generate", headers=h).json()

    def expected(s):
        return estimate_minutes((e["sets"], e["reps_min"], e["reps_max"], e["rest_seconds"]) for e in s["exercises"])

    assert all(s["est_minutes"] % 5 == 0 and s["est_minutes"] == expected(s) for s in plan["sessions"])

    # una rutina guardada con una fórmula anterior (valor desfasado en la BD) se muestra igualmente bien
    with get_engine().begin() as conn:
        conn.execute(text("UPDATE workout_sessions SET est_minutes = 7"))
    again = client.get(f"/workout-plans/{plan['id']}", headers=h).json()
    assert [s["est_minutes"] for s in again["sessions"]] == [expected(s) for s in again["sessions"]]
