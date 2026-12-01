from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.models import AuditLog

PROFILE = {"goal": "fat_loss", "experience_level": "intermediate", "days_per_week": 3, "session_minutes": 60,
           "health_data_consent": True, "height_cm": 180, "weight_kg": 85}


def day(n):  # hace n días
    return (datetime.now(UTC).date() - timedelta(days=n)).isoformat()


@pytest.fixture
def me(client, world):
    h, hm = world.h["admin"], world.h["member"]
    m = client.post("/members", json={"first_name": "Yo", "last_name": "Socio", "sex": "male",
                                      "user_id": str(world.users["member"].id)}, headers=h).json()
    return type("Me", (), {"hm": hm, "h": h, "member": m, "world": world})


@pytest.fixture
def consented(client, me):
    assert client.put("/me/sport-profile", json=PROFILE, headers=me.hm).status_code == 200
    return me


# ------------------------------------------------------------------ consentimiento
def test_health_data_requires_consent_profile(client, me):
    assert client.put("/me/measurements", json={"weight_kg": 80}, headers=me.hm).status_code == 409
    body = {"sleep_hours": 7, "sleep_quality": 3, "soreness": 2, "stress": 2, "energy": 3}
    assert client.put("/me/recovery", json=body, headers=me.hm).status_code == 409


def test_only_members_use_self_endpoints(client, world):
    for who in ("trainer", "admin"):
        assert client.get("/me/measurements", headers=world.h[who]).status_code == 403
        assert client.get("/me/adaptation", headers=world.h[who]).status_code == 403


# ------------------------------------------------------------------ medidas
def test_measurements_upsert_validation_and_summary(client, consented):
    hm = consented.hm
    for bad in ({}, {"weight_kg": 5}, {"weight_kg": 500}, {"waist_cm": 10}, {"body_fat_pct": 90},
                {"weight_kg": 80, "measured_on": (datetime.now(UTC).date() + timedelta(days=10)).isoformat()}):
        assert client.put("/me/measurements", json=bad, headers=hm).status_code == 422, bad
    for i, w in enumerate((85.0, 84.5, 84.0, 83.5, 83.0)):
        r = client.put("/me/measurements", json={"weight_kg": w, "measured_on": day(28 - i * 7)}, headers=hm)
        assert r.status_code == 200
    # corregir el mismo día no duplica
    first_day = day(28)
    client.put("/me/measurements", json={"weight_kg": 85.2, "measured_on": first_day}, headers=hm)
    rows = client.get("/me/measurements", headers=hm).json()
    assert len(rows) == 5 and rows[-1]["weight_kg"] == 85.2
    client.put("/me/measurements", json={"waist_cm": 90, "neck_cm": 38, "hip_cm": 100}, headers=hm)
    s = client.get("/me/body-summary", headers=hm).json()
    assert s["height_cm"] == 180.0 and s["bmi"] is not None and s["waist_hip_ratio"] == 0.9
    assert s["est_body_fat_pct"] is not None and s["weight_trend_per_week"] < 0
    assert "sostenible" in s["goal_feedback"] and "diagnóstico" in s["disclaimer"]
    today = client.get("/me/measurements", headers=hm).json()[0]
    assert today["weight_kg"] == 83.0 and today["waist_cm"] == 90.0     # mismo día: se conserva el peso previo
    assert client.delete(f"/me/measurements/{today['id']}", headers=hm).status_code == 204
    assert len(client.get("/me/measurements", headers=hm).json()) == 4


def test_summary_without_data_is_honest(client, consented):
    s = client.get("/me/body-summary", headers=consented.hm).json()
    assert s["latest"] is None and s["weight_trend_per_week"] is None and "al menos 3 veces" in s["goal_feedback"]


def test_audit_records_actions_but_never_values(client, db, consented):
    client.put("/me/measurements", json={"weight_kg": 83.7777}, headers=consented.hm)
    client.put("/me/recovery", json={"sleep_hours": 6.25, "sleep_quality": 2, "soreness": 4, "stress": 3, "energy": 2,
                                     "resting_hr": 61}, headers=consented.hm)
    logs = db.scalars(select(AuditLog).where(AuditLog.action.in_(["measurement.save", "recovery.checkin"]))).all()
    assert {entry.action for entry in logs} == {"measurement.save", "recovery.checkin"}
    dump = " ".join(str(entry.details) for entry in logs)
    assert "83.77" not in dump and "6.25" not in dump and "61" not in dump


# ------------------------------------------------------------------ recuperación
def test_recovery_checkin_scores_and_upserts(client, consented):
    hm = consented.hm
    good = client.put("/me/recovery", json={"sleep_hours": 8, "sleep_quality": 5, "soreness": 1, "stress": 1, "energy": 5}, headers=hm)
    assert good.status_code == 200 and good.json()["band"] == "good" and good.json()["score"] >= 90
    bad = client.put("/me/recovery", json={"sleep_hours": 4, "sleep_quality": 1, "soreness": 5, "stress": 5, "energy": 1}, headers=hm).json()
    assert bad["band"] == "low" and "profesional sanitario" in bad["advice"]
    hist = client.get("/me/recovery", headers=hm).json()
    assert len(hist) == 1 and hist[0]["band"] == "low"            # mismo día: se sustituye
    for body in ({"sleep_hours": 30, "sleep_quality": 3, "soreness": 3, "stress": 3, "energy": 3},
                 {"sleep_hours": 7, "sleep_quality": 6, "soreness": 3, "stress": 3, "energy": 3},
                 {"sleep_hours": 7, "sleep_quality": 3, "soreness": 3, "stress": 3, "energy": 3, "resting_hr": 10}):
        assert client.put("/me/recovery", json=body, headers=hm).status_code == 422


# ------------------------------------------------------------------ adaptación
def test_adaptation_with_no_training_says_insufficient(client, consented):
    r = client.get("/me/adaptation", headers=consented.hm).json()
    assert r["status"] == "insufficient_data" and len(r["weeks"]) == 8 and r["suggestions"]


# ------------------------------------------------------------------ alcance del personal
def test_staff_scope_and_tenant_isolation(client, consented):
    w = consented.world
    mid = consented.member["id"]
    client.put("/me/measurements", json={"weight_kg": 82}, headers=consented.hm)
    # el admin del gimnasio lo ve; el de otro gimnasio, 404; el entrenador no asignado, 404
    assert len(client.get(f"/members/{mid}/measurements", headers=w.h["admin"]).json()) == 1
    assert client.get(f"/members/{mid}/measurements", headers=w.h["admin_b"]).status_code == 404
    assert client.get(f"/members/{mid}/body-summary", headers=w.h["admin_b"]).status_code == 404
    assert client.get(f"/members/{mid}/recovery", headers=w.h["admin_b"]).status_code == 404
    assert client.get(f"/members/{mid}/adaptation", headers=w.h["admin_b"]).status_code == 404
    emp = client.post("/employees", json={"first_name": "T", "last_name": "P", "is_trainer": True,
                                          "user_id": str(w.users["trainer"].id)}, headers=w.h["admin"]).json()
    assert client.get(f"/members/{mid}/measurements", headers=w.h["trainer"]).status_code == 200   # entrenador general
    client.patch(f"/members/{mid}", json={"trainer_id": emp["id"]}, headers=w.h["admin"])
    assert client.get(f"/members/{mid}/measurements", headers=w.h["trainer"]).status_code == 200
    # el entrenador asignado puede registrar una medida de su cliente; un socio no puede usar el endpoint de personal
    assert client.put(f"/members/{mid}/measurements", json={"weight_kg": 81}, headers=w.h["trainer"]).status_code == 200
    assert client.put(f"/members/{mid}/measurements", json={"weight_kg": 81}, headers=consented.hm).status_code == 403
    assert client.get(f"/members/{mid}/adaptation", headers=consented.hm).status_code == 403
