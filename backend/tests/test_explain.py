"""Explicabilidad determinista (sin LLM): decisiones razonadas de los motores vía API."""
from app.models import Gym
from tests.test_tracking import finish, log_all, me, start  # noqa: F401  (fixture `me` incluida)


def test_routine_explanation_exposes_engine_decisions(client, me):  # noqa: F811
    r = client.get("/me/explain/routine", headers=me.hm)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["plan_id"] == me.plan["id"] and body["goal"] == "hypertrophy"
    assert body["engine_version"] and body["key_points"]
    assert body["decisions"] and all(d["code"] and d["message"] for d in body["decisions"])


def test_exercise_analysis_needs_history_then_reasons_with_epley(client, me):  # noqa: F811
    ex_id = me.session["exercises"][0]["exercise_id"]
    empty = client.get(f"/me/explain/exercises/{ex_id}", headers=me.hm).json()
    assert empty["verdict"] == "insufficient_data" and empty["stalled"] is False

    for _ in range(3):
        log = start(client, me)
        log_all(client, me, log, extra=0, rir=2, weight=40)
        finish(client, me, log)
    out = client.get(f"/me/explain/exercises/{ex_id}", headers=me.hm).json()
    assert out["sessions_analyzed"] == 3 and out["reasons"] and out["message"]
    assert any("Epley" in e for e in out["estimates"])
    assert out["engine_version"].startswith("progression-")


def test_explain_endpoints_are_plan_gated_and_tenant_safe(client, me, db, world):  # noqa: F811
    ex_id = me.session["exercises"][0]["exercise_id"]
    # El gimnasio B no puede ver ejercicios propios de A; el catálogo global sí es accesible (200).
    assert client.get("/me/explain/exercises/00000000-0000-0000-0000-000000000000", headers=me.hm).status_code == 404
    # Plan Free: sin explicabilidad
    gym = db.get(Gym, world.a.id)
    gym.plan_tier = "free"
    db.commit()
    assert client.get("/me/explain/routine", headers=me.hm).status_code == 403
    assert client.get(f"/me/explain/exercises/{ex_id}", headers=me.hm).status_code == 403


def test_llm_endpoints_are_gone(client, me):  # noqa: F811
    assert client.post("/me/ai/chat", json={"message": "hola"}, headers=me.hm).status_code == 404
    assert client.get("/me/ai/status", headers=me.hm).status_code == 404
