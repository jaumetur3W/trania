from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.models import AuditLog

PROFILE = {"goal": "fat_loss", "experience_level": "intermediate", "days_per_week": 3, "session_minutes": 60,
           "health_data_consent": True, "height_cm": 180, "weight_kg": 85}


def day(n=0):
    return (datetime.now(UTC).date() - timedelta(days=n)).isoformat()


def s(kind, value, n=0, source="healthkit"):
    return {"kind": kind, "day": day(n), "value": value, "source": source, "device": "Test"}


@pytest.fixture
def me(client, world):
    h, hm = world.h["admin"], world.h["member"]
    m = client.post("/members", json={"first_name": "Yo", "last_name": "Socio", "sex": "male",
                                      "user_id": str(world.users["member"].id)}, headers=h).json()
    return type("Me", (), {"hm": hm, "h": h, "member": m, "world": world})


@pytest.fixture
def ready(client, me):
    assert client.put("/me/sport-profile", json=PROFILE, headers=me.hm).status_code == 200
    for c in ("body", "recovery", "nutrition"):
        assert client.put(f"/me/health/consents/{c}", headers=me.hm).status_code == 200
    return me


def test_requires_sport_profile_consent_first(client, me):
    assert client.put("/me/health/consents/body", headers=me.hm).status_code == 409
    assert client.post("/me/health/samples", json={"samples": [s("weight_kg", 80)]}, headers=me.hm).status_code == 409


def test_only_members(client, world):
    assert client.get("/me/health/consents", headers=world.h["trainer"]).status_code == 403


def test_unknown_category_and_validation(client, ready):
    assert client.put("/me/health/consents/dna", headers=ready.hm).status_code == 404
    for bad in ({"kind": "bogus", "day": day(), "value": 1, "source": "healthkit"},
                {"kind": "weight_kg", "day": day(), "value": 80, "source": "fitbit"}):
        assert client.post("/me/health/samples", json={"samples": [bad]}, headers=ready.hm).status_code == 422
    assert client.post("/me/health/samples", json={"samples": []}, headers=ready.hm).status_code == 422


def test_ingest_is_idempotent_and_respects_consent_and_range(client, ready):
    hm = ready.hm
    body = {"samples": [s("weight_kg", 82.5), s("steps", 9000), s("weight_kg", 5, 1), s("calories", 2100)]}
    r = client.post("/me/health/samples", json=body, headers=hm).json()
    assert r == {"saved": 2, "skipped_no_consent": 1, "skipped_out_of_range": 1, "applied_to_measurements": 1}
    again = client.post("/me/health/samples", json={"samples": [s("weight_kg", 82.0)]}, headers=hm).json()
    assert again["saved"] == 1
    rows = client.get("/me/health/samples?kind=weight_kg", headers=hm).json()
    assert len(rows) == 1 and rows[0]["value"] == 82.0
    ms = client.get("/me/measurements", headers=hm).json()
    assert len(ms) == 1 and ms[0]["weight_kg"] == 82.0  # el valor importado se actualiza si nadie lo tocó


def test_manual_measurement_is_never_overwritten(client, ready):
    hm = ready.hm
    client.post("/me/health/samples", json={"samples": [s("weight_kg", 82.0)]}, headers=hm)
    assert client.put("/me/measurements", json={"weight_kg": 81.0, "measured_on": day()}, headers=hm).status_code == 200
    client.post("/me/health/samples", json={"samples": [s("weight_kg", 83.0)]}, headers=hm)
    assert client.get("/me/measurements", headers=hm).json()[0]["weight_kg"] == 81.0


def test_revoking_consent_deletes_imported_data(client, ready):
    hm = ready.hm
    client.post("/me/health/samples", json={"samples": [s("calories", 2000), s("weight_kg", 80)]}, headers=hm)
    assert client.delete("/me/health/consents/nutrition", headers=hm).status_code == 204
    kinds = {r["kind"] for r in client.get("/me/health/samples", headers=hm).json()}
    assert kinds == {"weight_kg"}
    granted = {c["category"]: c["granted"] for c in client.get("/me/health/consents", headers=hm).json()}
    assert granted["nutrition"] is False and granted["body"] is True
    again = client.post("/me/health/samples", json={"samples": [s("calories", 2000)]}, headers=hm).json()
    assert again["skipped_no_consent"] == 1


def test_nutrition_summary_and_targets(client, ready):
    hm = ready.hm
    assert client.put("/me/nutrition/target", json={"calories": 2000, "protein_g": 150}, headers=hm).status_code == 200
    assert client.put("/me/nutrition/target", json={"calories": 100}, headers=hm).status_code == 422
    samples = []
    for n in range(4):
        samples += [s("calories", 1500, n), s("protein_g", 90, n)]
    client.post("/me/health/samples", json={"samples": samples}, headers=hm)
    out = client.get("/me/nutrition?days=7", headers=hm).json()
    assert out["days_logged"] == 4 and out["avg_calories"] == 1500
    assert out["calorie_adherence_pct"] == 75 and out["protein_adherence_pct"] == 60
    assert any("por debajo" in n for n in out["notes"])


def test_staff_can_read_samples_and_set_targets(client, ready):
    w = ready.world
    mid = ready.member["id"]
    client.post("/me/health/samples", json={"samples": [s("weight_kg", 77.7)]}, headers=ready.hm)
    assert client.get(f"/members/{mid}/health/samples", headers=w.h["admin"]).status_code == 200
    assert client.put(f"/members/{mid}/nutrition/target", json={"calories": 2200}, headers=w.h["admin"]).status_code == 200
    assert client.get("/me/nutrition", headers=ready.hm).json()["target"]["calories"] == 2200


def test_audit_never_stores_values(client, ready):
    client.post("/me/health/samples", json={"samples": [s("weight_kg", 77.7)]}, headers=ready.hm)
    from app.core.db import _session_factory
    with _session_factory()() as db:
        rows = list(db.scalars(select(AuditLog).where(AuditLog.action.like("health.%"))))
    assert rows and all("77.7" not in str(r.details) for r in rows)


def test_rgpd_export_includes_health_samples(client, ready):
    client.post("/me/health/samples", json={"samples": [s("resting_hr", 55)]}, headers=ready.hm)
    mid = ready.member["id"]
    r = client.get(f"/members/{mid}/export", headers=ready.h)
    assert r.status_code == 200
    assert any(x["kind"] == "resting_hr" for x in r.json()["health_samples"])


# ------------------------------------------------------------------ HRV en la recuperación
CHECKIN = {"sleep_hours": 8, "sleep_quality": 4, "soreness": 2, "stress": 2, "energy": 4}


def _hrv_history(client, hm, values):
    client.post("/me/health/samples", json={"samples": [s("hrv_ms", v, n + 1) for n, v in enumerate(values)]}, headers=hm)


def test_hrv_below_personal_baseline_lowers_readiness(client, ready):
    hm = ready.hm
    ref = client.put("/me/recovery", json=CHECKIN, headers=hm).json()
    assert ref["hrv_ms"] is None
    _hrv_history(client, hm, [60, 62, 61, 63, 62, 60, 64])  # base ≈ 62
    client.post("/me/health/samples", json={"samples": [s("hrv_ms", 40)]}, headers=hm)  # hoy, ≈65 % de su base
    low = client.put("/me/recovery", json=CHECKIN, headers=hm).json()
    assert low["hrv_ms"] == 40  # se completa solo desde lo sincronizado
    assert low["score"] < ref["score"]
    assert any("HRV" in f for f in low["factors"])


def test_hrv_without_enough_history_does_not_penalise(client, ready):
    hm = ready.hm
    ref = client.put("/me/recovery", json=CHECKIN, headers=hm).json()["score"]
    _hrv_history(client, hm, [60, 62, 61])  # solo 3 días: no hay base fiable
    out = client.put("/me/recovery", json={**CHECKIN, "hrv_ms": 20}, headers=hm).json()
    assert out["hrv_ms"] == 20 and out["score"] == ref and not any("HRV" in f for f in out["factors"])


def test_hrv_validation_and_manual_value_wins(client, ready):
    hm = ready.hm
    assert client.put("/me/recovery", json={**CHECKIN, "hrv_ms": 2}, headers=hm).status_code == 422
    client.post("/me/health/samples", json={"samples": [s("hrv_ms", 90)]}, headers=hm)
    assert client.put("/me/recovery", json={**CHECKIN, "hrv_ms": 55}, headers=hm).json()["hrv_ms"] == 55


def test_resting_hr_is_also_filled_from_synced_data(client, ready):
    hm = ready.hm
    client.post("/me/health/samples", json={"samples": [s("resting_hr", 58)]}, headers=hm)
    assert client.put("/me/recovery", json=CHECKIN, headers=hm).json()["resting_hr"] == 58
