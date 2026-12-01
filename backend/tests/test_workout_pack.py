"""Smart Workout Pack: Smart Swap, entrenamiento libre, volumen semanal e importación/exportación de historial."""
import io

from sqlalchemy import select

from app.models import Equipment, Exercise, Member, PersonalRecord, WorkoutLog
from tests.test_tracking import finish, log_all, me, start  # noqa: F401  (fixture `me` incluida)


def ex_id(db, slug):
    return str(db.scalar(select(Exercise.id).where(Exercise.slug == slug, Exercise.gym_id.is_(None))))


def free(client, me, *slugs, db=None, name=None):  # noqa: F811
    body = {"exercise_ids": [ex_id(db, s) for s in slugs]}
    if name:
        body["name"] = name
    r = client.post("/me/workouts/start-free", json=body, headers=me.hm)
    assert r.status_code == 201, r.text
    return r.json()


def add_equipment(db, gym_id, name, category, status):
    db.add(Equipment(gym_id=gym_id, name=name, category=category, status=status))
    db.commit()


# ------------------------------------------------------------------ Smart Swap
def test_smart_swap_suggests_free_weights_when_the_machine_is_out_of_order(client, me, db, world):  # noqa: F811
    add_equipment(db, world.a.id, "Press pecho 1", "machine", "out_of_order")
    log = free(client, me, "machine-chest-press", db=db)
    el = log["exercises"][0]
    assert el["equipment_issue"] == ["machine"]                       # el runner puede avisar sin preguntar
    r = client.post("/me/workouts/current/swap-options", json={"exercise_log_id": el["id"]}, headers=me.hm)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["equipment_incident"] and body["missing_equipment"] == ["machine"] and body["out_of_service"] == ["Press pecho 1"]
    opts = body["options"]
    assert opts and all("machine" not in o["equipment"] for o in opts) and all(o["reasons"] for o in opts)
    assert opts[0]["free_weight"]
    # la sugerencia se puede aplicar con el endpoint de sustitución existente
    ok = client.post(f"/me/workouts/{log['id']}/exercises/{el['id']}/substitute", json={"exercise_id": opts[0]["exercise_id"]}, headers=me.hm)
    assert ok.status_code == 200, ok.text


def test_smart_swap_ignores_other_gyms_equipment_and_works_when_inventory_is_empty(client, me, db, world):  # noqa: F811
    add_equipment(db, world.b.id, "Máquina B", "machine", "out_of_order")          # avería en OTRO gimnasio
    log = free(client, me, "machine-chest-press", db=db)
    assert log["exercises"][0]["equipment_issue"] == []
    body = client.post("/me/workouts/current/swap-options", json={"exercise_log_id": log["exercises"][0]["id"]}, headers=me.hm).json()
    assert not body["equipment_incident"] and body["missing_equipment"] == [] and body["options"]
    assert any("machine" in o["equipment"] for o in body["options"])      # la máquina de A sigue siendo una opción válida


def test_smart_swap_rules_and_isolation(client, me, db, world):  # noqa: F811
    assert client.post("/me/workouts/current/swap-options", json={"exercise_log_id": "00000000-0000-0000-0000-000000000000"},
                       headers=me.hm).status_code == 404                 # sin sesión abierta
    log = free(client, me, "barbell-bench-press", db=db)
    el = log["exercises"][0]
    assert client.post("/me/workouts/current/swap-options", json={"exercise_log_id": "00000000-0000-0000-0000-000000000000"},
                       headers=me.hm).status_code == 404
    client.post(f"/me/workouts/{log['id']}/exercises/{el['id']}/sets", json={"reps": 8, "weight_kg": 60}, headers=me.hm)
    assert client.post("/me/workouts/current/swap-options", json={"exercise_log_id": el["id"]}, headers=me.hm).status_code == 409
    assert client.post("/me/workouts/current/swap-options", json={"exercise_log_id": el["id"]}, headers=world.h["admin"]).status_code == 403


# ------------------------------------------------------------------ entrenamiento libre
def test_free_workout_keeps_history_and_personal_records(client, me, db):  # noqa: F811
    log = free(client, me, "barbell-bench-press", "dumbbell-curl", db=db, name="Brazos y pecho")
    assert log["source"] == "free" and log["session_name"] == "Brazos y pecho" and log["session_id"] is None
    assert len(log["exercises"]) == 2 and all(e["target_sets"] >= 1 for e in log["exercises"])
    again = client.post("/me/workouts/start-free", json={}, headers=me.hm)
    assert again.status_code == 201 and again.json()["id"] == log["id"]          # idempotente
    log_all(client, me, log, reps=8, weight=50, n=3)
    done = finish(client, me, log)
    assert done["status"] == "completed" and done["working_sets"] == 6 and done["volume_kg"] == 2400.0
    assert done["duration_seconds"] is not None and done["new_records"]
    recs = client.get("/me/records", headers=me.hm).json()
    assert {r["exercise_name"] for r in recs} >= {"Press de banca con barra", "Curl con mancuernas"}
    assert client.get("/me/workouts", headers=me.hm).json()[0]["session_name"] == "Brazos y pecho"


def test_free_workout_exercise_management_and_conflicts(client, me, db, world):  # noqa: F811
    planned = start(client, me)
    assert client.post("/me/workouts/start-free", json={}, headers=me.hm).status_code == 409   # ya hay una sesión pautada
    assert client.post(f"/me/workouts/{planned['id']}/exercises", json={"exercise_id": ex_id(db, "plank")}, headers=me.hm).status_code == 409
    client.post(f"/me/workouts/{planned['id']}/abandon", headers=me.hm)
    log = free(client, me, db=db)
    assert log["exercises"] == []
    added = client.post(f"/me/workouts/{log['id']}/exercises", json={"exercise_id": ex_id(db, "plank")}, headers=me.hm)
    assert added.status_code == 201 and len(added.json()["exercises"]) == 1
    # ejercicio propio de OTRO gimnasio: no visible -> 404
    other = Exercise(gym_id=world.b.id, slug="otro", name="Ejercicio de B", primary_muscle="abs", movement_pattern="core",
                     exercise_type="isolation", equipment=["bodyweight"], difficulty=1, reps_min=8, reps_max=12, rest_seconds=60,
                     rir_recommended=2)
    db.add(other)
    db.commit()
    assert client.post(f"/me/workouts/{log['id']}/exercises", json={"exercise_id": str(other.id)}, headers=me.hm).status_code == 404
    el = added.json()["exercises"][0]["id"]
    assert client.delete(f"/me/workouts/{log['id']}/exercises/{el}", headers=me.hm).json()["exercises"] == []


# ------------------------------------------------------------------ volumen semanal
def test_weekly_volume_effective_vs_planned_and_trainer_scope(client, me, db, world):  # noqa: F811
    log = start(client, me)
    log_all(client, me, log, reps=8, weight=40, n=3, rir=2)
    finish(client, me, log)
    body = client.get("/me/volume/weekly", headers=me.hm).json()
    assert body["plan_name"] and body["mesocycle_week"] == 1 and body["volume_factor"] == 0.85
    rows = {m["muscle"]: m for m in body["muscles"]}
    assert body["total_effective_sets"] > 0 and body["total_planned_sets"] > 0 and len(rows) >= 12
    worked = [m for m in rows.values() if m["effective_sets"] > 0]
    assert worked and all(m["band"] in ("low", "below", "on_target", "above", "unplanned") for m in worked)
    # semana pasada: sin series
    old = client.get("/me/volume/weekly?week=2020-01-06", headers=me.hm).json()
    assert old["total_effective_sets"] == 0 and old["mesocycle_week"] is None and old["total_planned_sets"] == 0
    mid = me.member["id"]
    assert client.get(f"/members/{mid}/volume/weekly", headers=me.h).json()["total_effective_sets"] == body["total_effective_sets"]
    assert client.get(f"/members/{mid}/volume/weekly", headers=world.h["admin_b"]).status_code == 404
    assert client.get(f"/members/{mid}/volume/weekly", headers=world.h["trainer"]).status_code == 200   # entrenador general
    assert client.get(f"/members/{mid}/volume/weekly", headers=me.hm).status_code == 403


def test_warmups_and_far_from_failure_sets_do_not_count_as_effective(client, me, db):  # noqa: F811
    log = free(client, me, "barbell-bench-press", db=db)
    el = log["exercises"][0]["id"]
    for body in ({"reps": 10, "weight_kg": 20, "is_warmup": True}, {"reps": 10, "weight_kg": 40, "rir": 7}, {"reps": 8, "weight_kg": 60, "rir": 2}):
        assert client.post(f"/me/workouts/{log['id']}/exercises/{el}/sets", json=body, headers=me.hm).status_code == 201
    rows = {m["muscle"]: m for m in client.get("/me/volume/weekly", headers=me.hm).json()["muscles"]}
    assert rows["chest"]["effective_sets"] == 1.0 and rows["triceps"]["effective_sets"] == 0.5


# ------------------------------------------------------------------ importación / exportación
HEVY = (
    "title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe\n"
    '"Push","2026-03-02 18:30:00","2026-03-02 19:40:00","","Bench Press (Barbell)",,,0,warmup,40,10,,,\n'
    '"Push","2026-03-02 18:30:00","2026-03-02 19:40:00","","Bench Press (Barbell)",,,1,normal,80,8,,,8\n'
    '"Push","2026-03-02 18:30:00","2026-03-02 19:40:00","","Bench Press (Barbell)",,,2,normal,82.5,6,,,9\n'
    '"Push","2026-03-02 18:30:00","2026-03-02 19:40:00","","Ejercicio Raro",,,0,normal,10,10,,,\n'
    '"Pull","2026-03-04 18:00:00","2026-03-04 19:00:00","","Lat Pulldown (Cable)",,,0,normal,55,10,,,\n'
    '"Pull","2026-03-04 18:00:00","2026-03-04 19:00:00","","Pull Up",,,0,normal,0,5,,,\n'
)


def upload(client, me, csv_text, **form):  # noqa: F811
    return client.post("/me/history/import", files={"file": ("hevy.csv", io.BytesIO(csv_text.encode()), "text/csv")}, data=form, headers=me.hm)


def test_import_hevy_csv_creates_history_prs_and_is_idempotent(client, me, db, world):  # noqa: F811
    r = upload(client, me, HEVY)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["workouts_imported"] == 2 and body["sets_imported"] == 5 and body["personal_records_created"] > 0
    assert body["unmatched_exercises"] == [{"name": "Ejercicio Raro", "sets": 1}] and body["sets_rejected"] == 1
    hist = client.get("/me/workouts", headers=me.hm).json()
    assert {h["session_name"] for h in hist} >= {"Push", "Pull"}
    assert any(h["started_at"].startswith("2026-03-02") and h["volume_kg"] == 80 * 8 + 82.5 * 6 for h in hist)
    best = {r["kind"]: r for r in client.get("/me/records", headers=me.hm).json() if r["exercise_name"] == "Press de banca con barra"}
    assert best["max_weight"]["value"] == 82.5 and best["max_weight"]["achieved_at"].startswith("2026-03-02")
    # multi-tenant: todo lo importado lleva el gym_id del socio
    mid = db.scalar(select(Member.id).where(Member.user_id == world.users["member"].id))
    logs = list(db.scalars(select(WorkoutLog).where(WorkoutLog.member_id == mid, WorkoutLog.source == "import")))
    assert len(logs) == 2 and all(lg.gym_id == world.a.id for lg in logs)
    assert all(p.gym_id == world.a.id for p in db.scalars(select(PersonalRecord).where(PersonalRecord.member_id == mid)))
    again = upload(client, me, HEVY).json()
    assert again["workouts_imported"] == 0 and again["workouts_already_imported"] == 2 and again["sets_imported"] == 0
    assert len(client.get("/me/workouts", headers=me.hm).json()) == 2


def test_import_with_manual_exercise_map_pounds_and_invalid_input(client, me, db):  # noqa: F811
    csv_text = "Date,Workout Name,Exercise Name,Set Order,Weight,Reps,RPE\n2026-03-05 10:00:00,Legs,Mi sentadilla,1,225,5,9\n"
    assert upload(client, me, csv_text).json()["unmatched_exercises"][0]["name"] == "Mi sentadilla"
    ok = upload(client, me, csv_text, unit="lb", exercise_map=f'{{"mi sentadilla": "{ex_id(db, "barbell-back-squat")}"}}')
    assert ok.status_code == 200 and ok.json()["sets_imported"] == 1
    sets = client.get("/me/workouts", headers=me.hm).json()
    assert round(sets[0]["volume_kg"], 1) == round(225 * 0.45359237 * 5, 1)
    assert upload(client, me, csv_text, exercise_map='{"x": "00000000-0000-0000-0000-000000000000"}').status_code == 422
    assert upload(client, me, csv_text, exercise_map="no-json").status_code == 422
    assert upload(client, me, "a,b\n1,2\n").status_code == 422
    assert upload(client, me, csv_text, unit="stone").status_code == 422


def test_export_json_and_csv_roundtrip_and_rgpd_scope(client, me, db, world, make_user, auth):  # noqa: F811
    upload(client, me, HEVY)
    js = client.get("/me/history/export?format=json", headers=me.hm)
    assert js.status_code == 200 and "attachment" in js.headers["content-disposition"]
    data = js.json()
    assert data["export_metadata"]["format_version"] == "trania-history-1.0" and len(data["workouts"]) == 2
    assert data["personal_records"] and data["workouts"][0]["exercises"][0]["sets"]
    cs = client.get("/me/history/export?format=csv", headers=me.hm)
    assert cs.status_code == 200 and cs.text.splitlines()[0].startswith("title,start_time,end_time,exercise_title")
    # el CSV exportado se puede reimportar (otro socio del mismo gimnasio parte de cero)
    other = make_user("otro-socio@example.com", __import__("app.core.permissions", fromlist=["Role"]).Role.MEMBER, world.a)
    h2 = auth(other.email)
    client.post("/members", json={"first_name": "O", "last_name": "S", "user_id": str(other.id)}, headers=world.h["admin"])
    client.put("/me/sport-profile", json={"goal": "hypertrophy", "experience_level": "intermediate", "days_per_week": 3,
                                          "session_minutes": 60, "health_data_consent": True}, headers=h2)
    back = client.post("/me/history/import", files={"file": ("x.csv", io.BytesIO(cs.content), "text/csv")}, headers=h2)
    assert back.status_code == 200 and back.json()["sets_imported"] == 5
    # nada del primer socio es visible en la exportación del segundo salvo lo que él mismo importó
    assert len(client.get("/me/history/export?format=json", headers=h2).json()["workouts"]) == 2
    assert client.get("/me/history/export?format=xml", headers=me.hm).status_code == 422
    assert client.get("/me/history/export", headers=world.h["admin"]).status_code == 403
