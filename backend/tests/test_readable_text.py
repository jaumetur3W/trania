"""Los textos que genera el motor (decisiones, avisos, justificaciones) nunca enseñan identificadores internos."""
import re

from sqlalchemy import select

from app.models import WorkoutPlan
from tests.test_personal import register
from tests.test_tracking import PROFILE

# identificadores internos que nunca deben verse dentro de un texto
RAW = re.compile(r"\b(lower_back|upper_back|rear_delts|horizontal_push|vertical_push|horizontal_pull|vertical_pull|"
                 r"hypertrophy|fat_loss|reconditioning|beginner|intermediate|advanced|knee_extension|trunk_stability)\b")


def _generate(client, h):
    assert client.put("/me/sport-profile", json={**PROFILE, "limitations": ["lower_back"]}, headers=h).status_code == 200
    plan = client.post("/me/workout-plans/generate", headers=h)
    assert plan.status_code == 201, plan.text
    return plan.json()


def _texts(plan):
    out = [d["message"] for d in plan["rationale"]] + list(plan["warnings"])
    out += [e["justification"] or "" for s in plan["sessions"] for e in s["exercises"]]
    return out


def test_rutina_nueva_sin_identificadores_en_los_textos(client, auth):
    _, h = register(client, auth)
    plan = _generate(client, h)
    bad = [t for t in _texts(plan) if RAW.search(t)]
    assert not bad, bad
    explanation = client.get("/me/explain/routine", headers=h).json()
    bad = [t for t in explanation["key_points"] + [d["message"] for d in explanation["decisions"]] + explanation["warnings"] if RAW.search(t)]
    assert not bad, bad
    assert explanation["key_points"][0].startswith("Objetivo de la rutina: ")


def test_rutina_ya_guardada_con_identificadores_tambien_se_muestra_limpia(client, auth, db):
    _, h = register(client, auth)
    plan = _generate(client, h)
    row = db.scalars(select(WorkoutPlan)).first()
    row.rationale = [{"code": "volume", "message": "Series de upper_back y lower_back con patrón horizontal_push para hypertrophy/beginner"}]
    row.warnings = ["Volumen semanal de rear_delts (3 series) por debajo del objetivo"]
    db.commit()

    got = client.get(f"/workout-plans/{plan['id']}", headers=h).json()
    assert got["rationale"][0]["message"] == "Series de espalda alta y zona lumbar con patrón empuje horizontal para hipertrofia/principiante"
    assert got["warnings"] == ["Volumen semanal de deltoides posterior (3 series) por debajo del objetivo"]
    explanation = client.get("/me/explain/routine", headers=h).json()
    assert explanation["decisions"][0]["message"] == got["rationale"][0]["message"]
    assert explanation["warnings"] == got["warnings"]
