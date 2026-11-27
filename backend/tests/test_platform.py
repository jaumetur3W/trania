"""Métricas de la plataforma (solo SUPERADMIN) y contador anónimo de visitas a la web."""
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import text

from app.modules.platform import router as platform_router
from tests.test_personal import register
from tests.test_tracking import PROFILE

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/130 Safari/537.36"}


@pytest.fixture(autouse=True)
def _clean(db):
    db.execute(text("DELETE FROM site_visits"))
    db.commit()
    platform_router._hits.clear()
    yield
    platform_router._hits.clear()


def _summary(client, h, **params):
    return client.get("/platform/summary", params=params, headers=h)


def test_solo_el_superadmin_ve_las_metricas_de_la_plataforma(client, world):
    assert _summary(client, world.h["root"]).status_code == 200
    for who in ("admin", "trainer", "member", "admin_b"):
        assert _summary(client, world.h[who]).status_code == 403, who
    assert client.get("/platform/summary").status_code == 401


def test_un_servidor_sin_datos_devuelve_ceros_y_series_completas(client, world):
    r = _summary(client, world.h["root"], days=14).json()
    assert r["days"] == 14
    for block in (r["visits"], r["users"], r["training"]):
        assert len(block["series"]) == 14
    assert r["visits"]["total"] == 0 and r["training"]["workouts_total"] == 0
    days = [p["day"] for p in r["visits"]["series"]]
    assert days == sorted(days) and days[-1] == datetime.now(UTC).date().isoformat()   # sin huecos, hasta hoy


def test_cuenta_usuarios_gimnasios_y_entrenos(client, auth, world):
    # un usuario que entrena por su cuenta, con un entreno completado y una serie
    _, hp = register(client, auth, email="indep@example.com")
    assert client.put("/me/sport-profile", json=PROFILE, headers=hp).status_code == 200
    plan = client.post("/me/workout-plans/generate", headers=hp).json()
    log = client.post("/me/workouts/start", json={"session_id": plan["sessions"][0]["id"]}, headers=hp).json()
    el = log["exercises"][0]
    assert client.post(f"/me/workouts/{log['id']}/exercises/{el['id']}/sets", json={"reps": 8, "weight_kg": 40, "rir": 2}, headers=hp).status_code == 201
    assert client.post(f"/me/workouts/{log['id']}/finish", json={"feeling": 4}, headers=hp).status_code == 200

    r = _summary(client, world.h["root"]).json()
    u, g, t = r["users"], r["gyms"], r["training"]
    # world: 2 gimnasios; usuarios admin-a, trainer-a, member-a, admin-b (+ el independiente); el superadmin NO cuenta
    assert g["total"] == 2 and g["by_plan"] == {"pro": 2}          # el espacio personal no es un gimnasio
    assert u["total"] == 5 and u["personal"] == 1 and u["staff"] == 3 and u["gym_members"] == 1
    assert u["new_7d"] == 5 and u["new_30d"] == 5
    assert sum(p["value"] for p in u["series"]) == 5
    assert t["workouts_total"] == 1 and t["workouts_7d"] == 1 and t["athletes_7d"] == 1 and t["sets_30d"] == 1
    assert t["routines_active"] == 1 and t["routines_30d"] == 1
    assert sum(p["value"] for p in t["series"]) == 1
    assert u["active_7d"] >= 1                                       # inició sesión (el login de las pruebas)


def test_las_metricas_no_exponen_datos_personales(client, auth, world):
    register(client, auth, email="privado@example.com")
    body = _summary(client, world.h["root"]).text
    assert "privado@example.com" not in body and "@" not in body    # solo agregados


def test_el_contador_de_visitas_suma_sin_guardar_identificadores(client, world, db):
    for _ in range(3):
        assert client.post("/public/visit", headers=UA).status_code == 204
    r = _summary(client, world.h["root"]).json()["visits"]
    assert r["today"] == 3 and r["total"] == 3 and r["last_7d"] == 3 and r["series"][-1]["value"] == 3
    # la tabla solo tiene día y número: nada que identifique a nadie
    cols = [c[0] for c in db.execute(text("select column_name from information_schema.columns where table_name='site_visits' order by 1")).all()]
    assert cols == ["day", "views"]


def test_los_robots_no_cuentan_y_sin_navegador_tampoco(client, world):
    for ua in ("Googlebot/2.1", "Mozilla/5.0 (compatible; bingbot/2.0)", "curl/8.4", "python-requests/2.32", "HeadlessChrome/130"):
        assert client.post("/public/visit", headers={"User-Agent": ua}).status_code == 204
    assert client.post("/public/visit", headers={"User-Agent": ""}).status_code == 204
    assert _summary(client, world.h["root"]).json()["visits"]["total"] == 0


def test_el_ritmo_por_direccion_esta_limitado(client, world):
    for _ in range(40):
        assert client.post("/public/visit", headers={**UA, "X-Forwarded-For": "203.0.113.7"}).status_code == 204
    assert client.post("/public/visit", headers={**UA, "X-Forwarded-For": "203.0.113.8"}).status_code == 204   # otra IP sí cuenta
    assert _summary(client, world.h["root"]).json()["visits"]["total"] == 31      # 30 de la primera + 1


def test_las_visitas_de_otros_dias_van_a_su_dia(client, world, db):
    ayer = (datetime.now(UTC) - timedelta(days=1)).date()
    db.execute(text("INSERT INTO site_visits (day, views) VALUES (:d, 7)"), {"d": ayer})
    db.commit()
    client.post("/public/visit", headers=UA)
    v = _summary(client, world.h["root"]).json()["visits"]
    assert v["today"] == 1 and v["total"] == 8 and v["last_7d"] == 8
    assert v["series"][-2]["value"] == 7 and v["series"][-1]["value"] == 1


def test_parametro_days_fuera_de_rango(client, world):
    assert _summary(client, world.h["root"], days=3).status_code == 422
    assert _summary(client, world.h["root"], days=365).status_code == 422
