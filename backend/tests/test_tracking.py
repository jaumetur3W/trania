from datetime import UTC, datetime, timedelta

import pytest

PROFILE = {"goal": "hypertrophy", "experience_level": "intermediate", "days_per_week": 3, "session_minutes": 60, "health_data_consent": True}


@pytest.fixture
def me(client, world):
    """Socio con cuenta, perfil y rutina activa. Devuelve cabeceras, plan y sesión 1."""
    h, hm = world.h["admin"], world.h["member"]
    m = client.post("/members", json={"first_name": "Yo", "last_name": "Socio", "user_id": str(world.users["member"].id)}, headers=h).json()
    assert client.put("/me/sport-profile", json=PROFILE, headers=hm).status_code == 200
    plan = client.post("/me/workout-plans/generate", headers=hm).json()
    return type("Me", (), {"hm": hm, "h": h, "member": m, "plan": plan, "session": plan["sessions"][0], "world": world})


def start(client, me, session=None):
    r = client.post("/me/workouts/start", json={"session_id": (session or me.session)["id"]}, headers=me.hm)
    assert r.status_code in (200, 201), r.text
    return r.json()


def log_all(client, me, log, extra=0, rir=2, reps=None, weight=40.0, n=3):
    for ex in log["exercises"]:
        for _ in range(n):
            r = client.post(f"/me/workouts/{log['id']}/exercises/{ex['id']}/sets",
                            json={"reps": reps or ex["reps_max"] + extra, "weight_kg": weight, "rir": rir}, headers=me.hm)
            assert r.status_code == 201, r.text


def finish(client, me, log, feeling=4):
    r = client.post(f"/me/workouts/{log['id']}/finish", json={"feeling": feeling}, headers=me.hm)
    assert r.status_code == 200, r.text
    return r.json()


# ------------------------------------------------------------------ inicio
def test_start_snapshots_the_plan_and_is_idempotent(client, me):
    log = start(client, me)
    assert log["status"] == "in_progress" and len(log["exercises"]) == len(me.session["exercises"])
    first, plan_first = log["exercises"][0], me.session["exercises"][0]
    assert first["exercise_id"] == plan_first["exercise_id"] and first["target_sets"] == plan_first["sets"]
    assert first["last_session"] is None and first["sets"] == []
    again = client.post("/me/workouts/start", json={"session_id": me.session["id"]}, headers=me.hm)
    assert again.status_code == 201 and again.json()["id"] == log["id"]
    other = client.post("/me/workouts/start", json={"session_id": me.plan["sessions"][1]["id"]}, headers=me.hm)
    assert other.status_code == 409
    assert client.get("/me/workouts/current", headers=me.hm).json()["id"] == log["id"]


def test_cannot_start_foreign_or_archived_sessions(client, me, world):
    assert client.post("/me/workouts/start", json={"session_id": "00000000-0000-0000-0000-000000000000"}, headers=me.hm).status_code == 404
    client.post("/me/workout-plans/generate", headers=me.hm)                      # el plan anterior queda archivado
    assert client.post("/me/workouts/start", json={"session_id": me.session["id"]}, headers=me.hm).status_code == 404
    assert client.post("/me/workouts/start", json={"session_id": me.session["id"]}, headers=world.h["trainer"]).status_code == 403


# ------------------------------------------------------------------ series
def test_logging_sets_validation_and_personal_records(client, me):
    log = start(client, me)
    ex = log["exercises"][0]
    url = f"/me/workouts/{log['id']}/exercises/{ex['id']}/sets"
    for bad in ({"reps": 0}, {"reps": 101}, {"reps": 5, "weight_kg": -1}, {"reps": 5, "rir": 11}, {"reps": 5, "rpe": 11}, {}):
        assert client.post(url, json=bad, headers=me.hm).status_code == 422, bad
    warm = client.post(url, json={"reps": 12, "weight_kg": 20, "is_warmup": True}, headers=me.hm).json()
    assert warm["set_number"] == 1 and warm["new_records"] == []                   # el calentamiento no cuenta
    s1 = client.post(url, json={"reps": 8, "weight_kg": 50, "rir": 2}, headers=me.hm).json()
    assert s1["set_number"] == 2 and set(s1["new_records"]) == {"max_weight", "est_1rm"}
    s2 = client.post(url, json={"reps": 8, "weight_kg": 50}, headers=me.hm).json()
    assert s2["new_records"] == []                                                  # igualar no es batir
    s3 = client.post(url, json={"reps": 8, "weight_kg": 52.5}, headers=me.hm).json()
    assert set(s3["new_records"]) == {"max_weight", "est_1rm"}
    detail = client.get(f"/me/workouts/{log['id']}", headers=me.hm).json()["exercises"][0]
    assert [s["set_number"] for s in detail["sets"]] == [1, 2, 3, 4] and detail["best"]["max_weight"] == 52.5
    recs = client.get("/me/records", headers=me.hm).json()
    assert {r["kind"] for r in recs} == {"max_weight", "est_1rm"} and max(r["value"] for r in recs if r["kind"] == "max_weight") == 52.5


def test_bodyweight_sets_track_max_reps(client, me):
    log = start(client, me)
    ex = log["exercises"][0]
    r = client.post(f"/me/workouts/{log['id']}/exercises/{ex['id']}/sets", json={"reps": 12}, headers=me.hm).json()
    assert r["new_records"] == ["max_reps"]


def test_edit_delete_and_closed_sessions(client, me):
    log = start(client, me)
    ex = log["exercises"][0]
    base = f"/me/workouts/{log['id']}"
    s = client.post(f"{base}/exercises/{ex['id']}/sets", json={"reps": 8, "weight_kg": 60}, headers=me.hm).json()
    assert client.patch(f"{base}/sets/{s['id']}", json={"reps": 7}, headers=me.hm).json()["reps"] == 7
    assert client.patch(f"{base}/sets/{s['id']}", json={"reps": 0}, headers=me.hm).status_code == 422
    assert client.delete(f"{base}/sets/{s['id']}", headers=me.hm).status_code == 204
    assert client.get("/me/records", headers=me.hm).json() == []                    # sin serie no hay marca
    assert client.delete(f"{base}/sets/{s['id']}", headers=me.hm).status_code == 404
    client.post(f"{base}/abandon", headers=me.hm)
    assert client.post(f"{base}/exercises/{ex['id']}/sets", json={"reps": 5}, headers=me.hm).status_code == 409


def test_logs_are_private_to_their_owner(client, me, world, make_user, auth):
    from app.core.permissions import Role
    log = start(client, me)
    ex = log["exercises"][0]
    u = make_user("otro@example.com", Role.MEMBER, world.a)
    client.post("/members", json={"first_name": "O", "last_name": "T", "user_id": str(u.id)}, headers=me.h)
    ho = auth("otro@example.com")
    assert client.get(f"/me/workouts/{log['id']}", headers=ho).status_code == 404
    assert client.post(f"/me/workouts/{log['id']}/exercises/{ex['id']}/sets", json={"reps": 5}, headers=ho).status_code == 404
    assert client.post(f"/me/workouts/{log['id']}/finish", json={}, headers=ho).status_code == 404
    assert client.get(f"/me/workouts/{log['id']}", headers=world.h["admin_b"]).status_code in (403, 404)


# ------------------------------------------------------------------ sustituciones
def test_substitution_rules(client, me):
    log = start(client, me)
    ex = log["exercises"][0]
    alts = client.get(f"/exercises/{ex['exercise_id']}/alternatives", headers=me.hm).json()
    assert alts
    r = client.post(f"/me/workouts/{log['id']}/exercises/{ex['id']}/substitute", json={"exercise_id": alts[0]["id"]}, headers=me.hm)
    assert r.status_code == 200
    swapped = r.json()["exercises"][0]
    assert swapped["exercise_id"] == alts[0]["id"] and swapped["substituted_for_exercise_id"] == ex["exercise_id"]
    other_muscle = next(e for e in client.get("/exercises?limit=300", headers=me.hm).json() if e["primary_muscle"] != swapped["primary_muscle"])
    assert client.post(f"/me/workouts/{log['id']}/exercises/{ex['id']}/substitute", json={"exercise_id": other_muscle["id"]}, headers=me.hm).status_code == 422
    assert client.post(f"/me/workouts/{log['id']}/exercises/{ex['id']}/substitute", json={"exercise_id": swapped["exercise_id"]}, headers=me.hm).status_code == 404
    client.post(f"/me/workouts/{log['id']}/exercises/{ex['id']}/sets", json={"reps": 8, "weight_kg": 20}, headers=me.hm)
    assert client.post(f"/me/workouts/{log['id']}/exercises/{ex['id']}/substitute", json={"exercise_id": alts[1]["id"]}, headers=me.hm).status_code == 409


def test_substitution_respects_limitations_and_equipment(client, me):
    client.put("/me/sport-profile", json={**PROFILE, "limitations": ["shoulder"], "equipment": ["machine", "bodyweight"]}, headers=me.hm)
    log = start(client, me)
    ex = log["exercises"][0]
    every = {e["id"]: e for e in client.get("/exercises?limit=300", headers=me.hm).json()}
    primary = every[ex["exercise_id"]]["primary_muscle"]
    bad = next((e for e in every.values() if e["primary_muscle"] == primary and e["id"] != ex["exercise_id"]
                and (set(e["equipment"]) - {"machine", "bodyweight"} or "shoulder" in e["joint_stress"])), None)
    if bad:
        assert client.post(f"/me/workouts/{log['id']}/exercises/{ex['id']}/substitute", json={"exercise_id": bad["id"]}, headers=me.hm).status_code == 422


# ------------------------------------------------------------------ fin de sesión y progresión
def test_finish_needs_work_and_creates_explained_recommendations(client, me):
    log = start(client, me)
    assert client.post(f"/me/workouts/{log['id']}/finish", json={}, headers=me.hm).status_code == 422
    log_all(client, me, log, reps=8, weight=40, n=3)
    done = finish(client, me, log, feeling=4)
    assert done["status"] == "completed" and done["finished_at"] and done["recommendations"]
    assert done["new_records"]
    for r in done["recommendations"]:
        assert r["message"] and r["reasons"] and r["confidence"] == "low" and r["status"] == "pending"
        assert r["kind"] in ("maintain", "add_reps", "increase_load")
        assert r["kind"] != "increase_load"                              # una sola sesión nunca basta para subir carga
    assert client.post(f"/me/workouts/{log['id']}/finish", json={}, headers=me.hm).status_code == 409
    assert client.get("/me/workouts", headers=me.hm).json()[0]["working_sets"] > 0


def test_two_sessions_at_the_top_recommend_a_raise_and_accepting_it_sets_next_load(client, me):
    for _ in range(2):
        log = start(client, me)
        log_all(client, me, log, extra=0, rir=2, weight=40)
        done = finish(client, me, log)
    ups = [r for r in done["recommendations"] if r["kind"] == "increase_load"]
    assert ups, [r["kind"] for r in done["recommendations"]]
    up = ups[0]
    assert up["details"]["to_kg"] > up["details"]["from_kg"] == 40.0 and up["confidence"] == "medium"
    pending = client.get("/me/recommendations", headers=me.hm).json()
    assert up["id"] in {r["id"] for r in pending}
    nxt = start(client, me)                                              # sin aceptar: se propone la carga anterior
    ex = next(e for e in nxt["exercises"] if e["exercise_id"] == up["exercise_id"])
    assert ex["suggested_weight_kg"] == 40.0 and ex["last_session"]["sets"]
    client.post(f"/me/workouts/{nxt['id']}/abandon", headers=me.hm)
    r = client.post(f"/recommendations/{up['id']}/apply", headers=me.hm)
    assert r.status_code == 200 and r.json()["status"] == "applied"
    nxt2 = start(client, me)
    ex2 = next(e for e in nxt2["exercises"] if e["exercise_id"] == up["exercise_id"])
    assert ex2["suggested_weight_kg"] == up["details"]["to_kg"] and "aceptada" in ex2["suggestion_note"]
    assert client.post(f"/recommendations/{up['id']}/apply", headers=me.hm).status_code == 409


def test_fatigue_blocks_raises(client, me):
    for feeling in (2, 2):
        log = start(client, me)
        log_all(client, me, log, extra=0, rir=2, weight=40)
        done = finish(client, me, log, feeling=feeling)
    kinds = {r["kind"] for r in done["recommendations"] if r["exercise_id"]}
    assert "increase_load" not in kinds and kinds & {"decrease_volume", "deload"}


def test_missed_reps_never_raise(client, me):
    for _ in range(2):
        log = start(client, me)
        log_all(client, me, log, reps=2, weight=60)
        done = finish(client, me, log)
    assert not any(r["kind"] == "increase_load" for r in done["recommendations"])
    assert {r["kind"] for r in done["recommendations"] if r["exercise_id"]} & {"maintain", "decrease_load"}


def test_new_recommendations_supersede_old_pending_ones(client, me):
    for _ in range(3):
        log = start(client, me)
        log_all(client, me, log, extra=0, weight=40)
        finish(client, me, log)
    pending = client.get("/me/recommendations", headers=me.hm).json()
    per_exercise = [r["exercise_id"] for r in pending if r["exercise_id"]]
    assert len(per_exercise) == len(set(per_exercise))                    # a lo sumo una pendiente por ejercicio
    assert client.get("/me/recommendations?status=superseded", headers=me.hm).json()


def test_dismiss_and_isolation_of_recommendations(client, me, world, make_user, auth):
    from app.core.permissions import Role
    log = start(client, me)
    log_all(client, me, log, reps=8, weight=40)
    rec = finish(client, me, log)["recommendations"][0]
    u = make_user("otro@example.com", Role.MEMBER, world.a)
    client.post("/members", json={"first_name": "O", "last_name": "T", "user_id": str(u.id)}, headers=me.h)
    assert client.post(f"/recommendations/{rec['id']}/dismiss", headers=auth("otro@example.com")).status_code == 404
    assert client.post(f"/recommendations/{rec['id']}/dismiss", headers=world.h["admin_b"]).status_code == 404
    assert client.post(f"/recommendations/{rec['id']}/dismiss", headers=me.hm).json()["status"] == "dismissed"


def test_low_adherence_recommends_reviewing_the_plan(client, me, db):
    from sqlalchemy import update

    from app.models import WorkoutPlan
    db.execute(update(WorkoutPlan).values(created_at=datetime.now(UTC) - timedelta(days=30)))
    db.commit()
    log = start(client, me)
    log_all(client, me, log, reps=8, weight=40)
    recs = finish(client, me, log)["recommendations"]
    review = [r for r in recs if r["kind"] == "review_plan"]
    assert review and review[0]["exercise_id"] is None and "frecuencia" in review[0]["message"]


def test_progress_history_and_staff_views(client, me, world):
    for w in (40, 42.5):
        log = start(client, me)
        log_all(client, me, log, reps=8, weight=w)
        finish(client, me, log)
    ex_id = log["exercises"][0]["exercise_id"]
    pts = client.get(f"/me/exercises/{ex_id}/progress", headers=me.hm).json()
    assert [p["top_weight_kg"] for p in pts] == [40.0, 42.5] and pts[1]["est_1rm"] > pts[0]["est_1rm"] and pts[0]["volume_kg"] > 0
    mid = me.member["id"]
    h = me.h
    assert len(client.get(f"/members/{mid}/workouts", headers=h).json()) == 2
    assert client.get(f"/members/{mid}/records", headers=h).json()
    assert client.get(f"/members/{mid}/recommendations", headers=h).json()
    assert len(client.get(f"/members/{mid}/exercises/{ex_id}/progress", headers=h).json()) == 2
    assert client.get(f"/members/{mid}/workouts", headers=world.h["admin_b"]).status_code == 404
    assert client.get(f"/members/{mid}/workouts", headers=world.h["trainer"]).status_code == 200     # los entrenadores son generales
    assert client.get(f"/members/{mid}/workouts", headers=me.hm).status_code == 403


def test_history_reports_which_plan_session_each_workout_was(client, world):
    """La app usa session_id para saber qué sesión del plan toca después."""
    import uuid as _uuid

    from tests.test_training import PROFILE, link_member
    h, hm = world.h["admin"], world.h["member"]
    m = link_member(client, h, world.users["member"])
    client.put(f"/members/{m['id']}/sport-profile", json=PROFILE, headers=h)
    plan = client.post(f"/members/{m['id']}/workout-plans/generate", headers=h).json()
    sid = plan["sessions"][0]["id"]
    log = client.post("/me/workouts/start", json={"session_id": sid}, headers=hm).json()
    client.post(f"/me/workouts/{log['id']}/abandon", headers=hm)
    row = client.get("/me/workouts", headers=hm).json()[0]
    assert row["session_id"] == sid and _uuid.UUID(row["id"]) == _uuid.UUID(log["id"])
