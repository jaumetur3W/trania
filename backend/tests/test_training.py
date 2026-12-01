import uuid

PROFILE = {"goal": "hypertrophy", "experience_level": "intermediate", "days_per_week": 4, "session_minutes": 60,
           "health_data_consent": True}


def link_member(client, h, user, first="Yo", **kw):
    r = client.post("/members", json={"first_name": first, "last_name": "Socio", "user_id": str(user.id), **kw}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def new_member(client, h, first="Ana", **kw):
    return client.post("/members", json={"first_name": first, "last_name": "L", **kw}, headers=h).json()


# ------------------------------------------------------------------ biblioteca
def test_catalog_is_seeded_and_filterable(client, world):
    h = world.h["admin"]
    allx = client.get("/exercises?limit=300", headers=h).json()
    assert len(allx) >= 50 and all(e["gym_id"] is None for e in allx)
    chest = client.get("/exercises?muscle=chest", headers=h).json()
    assert chest and all(e["primary_muscle"] == "chest" or "chest" in e["secondary_muscles"] for e in chest)
    assert all("dumbbell" in e["equipment"] for e in client.get("/exercises?equipment=dumbbell", headers=h).json())
    assert all(e["difficulty"] == 1 for e in client.get("/exercises?max_difficulty=1&limit=300", headers=h).json())
    assert [e["name"] for e in client.get("/exercises?q=dominadas", headers=h).json()] == ["Dominadas", "Dominadas asistidas en máquina"]
    assert len(client.get("/muscle-groups", headers=h).json()) == 12
    one = chest[0]
    detail = client.get(f"/exercises/{one['id']}", headers=world.h["member"]).json()   # el socio también consulta
    assert detail["technique"] and detail["common_mistakes"]


def test_custom_exercises_are_private_to_their_gym(client, world):
    body = {"name": "Press Landmine", "primary_muscle": "shoulders", "movement_pattern": "vertical_push", "exercise_type": "compound",
            "equipment": ["barbell"], "difficulty": 2, "joint_stress": ["shoulder"], "reps_min": 6, "reps_max": 10}
    r = client.post("/exercises", json=body, headers=world.h["admin"])
    assert r.status_code == 201, r.text
    ex = r.json()
    assert ex["gym_id"] == str(world.a.id) and ex["slug"] == "press-landmine"
    assert client.post("/exercises", json=body, headers=world.h["admin"]).json()["slug"] == "press-landmine-2"   # nombre repetido
    names_b = {e["name"] for e in client.get("/exercises?limit=300", headers=world.h["admin_b"]).json()}
    assert "Press Landmine" not in names_b
    assert client.get(f"/exercises/{ex['id']}", headers=world.h["admin_b"]).status_code == 404
    assert client.patch(f"/exercises/{ex['id']}", json={"description": "x"}, headers=world.h["admin_b"]).status_code == 404
    assert client.patch(f"/exercises/{ex['id']}", json={"description": "Con barra en landmine"}, headers=world.h["admin"]).status_code == 200
    assert client.delete(f"/exercises/{ex['id']}", headers=world.h["admin"]).status_code == 204
    assert client.get(f"/exercises/{ex['id']}", headers=world.h["admin"]).status_code == 404


def test_global_catalog_only_editable_by_superadmin_and_roles(client, world):
    g = client.get("/exercises?q=plancha", headers=world.h["admin"]).json()[0]
    assert client.patch(f"/exercises/{g['id']}", json={"description": "x"}, headers=world.h["admin"]).status_code == 403
    assert client.delete(f"/exercises/{g['id']}", headers=world.h["admin"]).status_code == 403
    assert client.patch(f"/exercises/{g['id']}", json={"description": "Mejorada"}, headers=world.h["root"]).status_code == 200
    for who in ("trainer", "member"):
        assert client.post("/exercises", json={"name": "Nuevo"}, headers=world.h[who]).status_code in (403, 422)


def test_exercise_validation(client, world):
    h = world.h["admin"]
    ok = {"name": "Ejercicio X", "primary_muscle": "chest", "movement_pattern": "fly", "exercise_type": "isolation", "equipment": ["cable"], "difficulty": 1}
    assert client.post("/exercises", json={**ok, "primary_muscle": "cerebro"}, headers=h).status_code == 422
    assert client.post("/exercises", json={**ok, "equipment": ["laser"]}, headers=h).status_code == 422
    assert client.post("/exercises", json={**ok, "difficulty": 9}, headers=h).status_code == 422
    assert client.post("/exercises", json={**ok, "reps_min": 12, "reps_max": 5}, headers=h).status_code == 422
    assert client.post("/exercises", json={**ok, "movement_pattern": "Con Espacios"}, headers=h).status_code == 422


def test_alternatives_are_compatible(client, world):
    h = world.h["admin"]
    bench = client.get("/exercises?q=press de banca", headers=h).json()[0]
    alts = client.get(f"/exercises/{bench['id']}/alternatives?available_equipment=machine&available_equipment=dumbbell&avoid_joints=wrist", headers=h).json()
    assert alts and all(a["primary_muscle"] == "chest" and a["id"] != bench["id"] for a in alts)
    assert all(set(a["equipment"]) <= {"machine", "dumbbell", "bodyweight"} and "wrist" not in a["joint_stress"] for a in alts)
    assert alts[0]["movement_pattern"] == "horizontal_push"          # lo más parecido primero


# ------------------------------------------------------------------ perfil deportivo
def test_profile_requires_consent_and_validates(client, world):
    h = world.h["admin"]
    m = new_member(client, h)
    url = f"/members/{m['id']}/sport-profile"
    assert client.get(url, headers=h).status_code == 404
    assert client.put(url, json={**PROFILE, "health_data_consent": False}, headers=h).status_code == 422
    body = {k: v for k, v in PROFILE.items() if k != "health_data_consent"}
    assert client.put(url, json=body, headers=h).status_code == 422
    for bad in ({"goal": "volar"}, {"days_per_week": 9}, {"session_minutes": 5}, {"limitations": ["alma"]}, {"equipment": ["jetpack"]}, {"weight_kg": 5}):
        assert client.put(url, json={**PROFILE, **bad}, headers=h).status_code == 422, bad
    r = client.put(url, json={**PROFILE, "limitations": ["knee"], "weight_kg": 80, "height_cm": 178}, headers=h)
    assert r.status_code == 200 and r.json()["limitations"] == ["knee"] and r.json()["health_data_consent_at"]
    first_consent = r.json()["health_data_consent_at"]
    r2 = client.put(url, json={**PROFILE, "goal": "strength"}, headers=h).json()
    assert r2["goal"] == "strength" and r2["health_data_consent_at"] == first_consent and r2["limitations"] == []


def test_profile_scope_trainer_tenant_and_audit_has_no_health_data(client, world, db):
    from sqlalchemy import select

    from app.models import AuditLog
    h, ht = world.h["admin"], world.h["trainer"]
    emp = client.post("/employees", json={"first_name": "T", "last_name": "P", "is_trainer": True, "user_id": str(world.users["trainer"].id)}, headers=h).json()
    mine = new_member(client, h, "Mio", trainer_id=emp["id"])
    other = new_member(client, h, "Otro")
    assert client.put(f"/members/{mine['id']}/sport-profile", json={**PROFILE, "limitations_note": "dolor lumbar", "weight_kg": 91}, headers=ht).status_code == 200
    assert client.put(f"/members/{other['id']}/sport-profile", json=PROFILE, headers=ht).status_code == 200   # entrenador general
    assert client.get(f"/members/{mine['id']}/sport-profile", headers=world.h["admin_b"]).status_code == 404
    assert client.get(f"/members/{mine['id']}/sport-profile", headers=world.h["member"]).status_code == 403
    profile_logs = [a for a in db.scalars(select(AuditLog)) if a.action == "sport_profile.create"]
    assert len(profile_logs) == 2                                   # «mine» y «other» (el entrenador es general)
    assert all("dolor lumbar" not in str(a.details) and "weight_kg" not in a.details for a in profile_logs)


def test_profile_rejects_foreign_or_conflicting_exercises(client, world):
    h = world.h["admin"]
    m = new_member(client, h)
    url = f"/members/{m['id']}/sport-profile"
    mine = client.post("/exercises", json={"name": "Propio A", "primary_muscle": "chest", "movement_pattern": "fly", "exercise_type": "isolation", "equipment": ["cable"], "difficulty": 1}, headers=h).json()
    theirs = client.post("/exercises", json={"name": "Propio B", "primary_muscle": "chest", "movement_pattern": "fly", "exercise_type": "isolation", "equipment": ["cable"], "difficulty": 1}, headers=world.h["admin_b"]).json()
    assert client.put(url, json={**PROFILE, "preferred_exercise_ids": [theirs["id"]]}, headers=h).status_code == 422
    assert client.put(url, json={**PROFILE, "preferred_exercise_ids": [str(uuid.uuid4())]}, headers=h).status_code == 422
    assert client.put(url, json={**PROFILE, "preferred_exercise_ids": [mine["id"]], "disliked_exercise_ids": [mine["id"]]}, headers=h).status_code == 422
    assert client.put(url, json={**PROFILE, "preferred_exercise_ids": [mine["id"]]}, headers=h).status_code == 200


def test_member_self_profile(client, world):
    h, hm = world.h["admin"], world.h["member"]
    m = link_member(client, h, world.users["member"])
    assert client.get("/me/sport-profile", headers=hm).status_code == 404
    assert client.put("/me/sport-profile", json=PROFILE, headers=hm).status_code == 200
    assert client.get("/me/sport-profile", headers=hm).json()["member_id"] == m["id"]
    assert client.get("/me/sport-profile", headers=world.h["trainer"]).status_code == 403


# ------------------------------------------------------------------ rutinas
def test_generation_requires_profile(client, world):
    m = new_member(client, world.h["admin"])
    assert client.post(f"/members/{m['id']}/workout-plans/generate", headers=world.h["admin"]).status_code == 409


def test_generate_persist_and_archive_previous(client, world):
    h = world.h["admin"]
    m = new_member(client, h, birth_date="1990-05-01")
    client.put(f"/members/{m['id']}/sport-profile", json=PROFILE, headers=h)
    r = client.post(f"/members/{m['id']}/workout-plans/generate", json={"name": "Mi bloque"}, headers=h)
    assert r.status_code == 201, r.text
    plan = r.json()
    assert plan["name"] == "Mi bloque" and plan["status"] == "active" and len(plan["sessions"]) == 4
    assert plan["generator_version"].startswith("rules-") and {d["code"] for d in plan["rationale"]} >= {"split", "volume", "loads"}
    assert plan["weekly_sets"]["chest"] > 0 and plan["warnings"]
    for s in plan["sessions"]:
        assert s["exercises"] and [e["position"] for e in s["exercises"]] == list(range(1, len(s["exercises"]) + 1))
        assert all(e["exercise_name"] and e["reps_min"] <= e["reps_max"] and e["justification"] for e in s["exercises"])
    second = client.post(f"/members/{m['id']}/workout-plans/generate", headers=h).json()
    plans = client.get(f"/members/{m['id']}/workout-plans", headers=h).json()
    assert [p["status"] for p in plans] == ["active", "archived"] and plans[0]["id"] == second["id"]
    got = client.get(f"/workout-plans/{plan['id']}", headers=h).json()
    assert got["status"] == "archived" and len(got["sessions"]) == 4


def test_generated_plan_respects_limitations_and_custom_exercises(client, world):
    h = world.h["admin"]
    m = new_member(client, h)
    client.put(f"/members/{m['id']}/sport-profile", json={**PROFILE, "limitations": ["knee", "shoulder"], "equipment": ["dumbbell", "bench", "bodyweight"]}, headers=h)
    plan = client.post(f"/members/{m['id']}/workout-plans/generate", headers=h).json()
    by_id = {e["id"]: e for e in client.get("/exercises?limit=300", headers=h).json()}
    used = [by_id[e["exercise_id"]] for s in plan["sessions"] for e in s["exercises"]]
    assert used
    for e in used:
        assert not {"knee", "shoulder"} & set(e["joint_stress"]) and set(e["equipment"]) <= {"dumbbell", "bench", "bodyweight"}, e["name"]
    assert any(d["code"] == "limitations" for d in plan["rationale"])
    # un ejercicio propio preferido entra en la rutina sin tocar el motor
    mine = client.post("/exercises", json={"name": "Jalón neutro", "primary_muscle": "lats", "movement_pattern": "vertical_pull", "exercise_type": "compound", "equipment": ["dumbbell"], "difficulty": 1}, headers=h).json()
    client.put(f"/members/{m['id']}/sport-profile", json={**PROFILE, "preferred_exercise_ids": [mine["id"]], "equipment": ["dumbbell", "bench", "bodyweight"]}, headers=h)
    plan2 = client.post(f"/members/{m['id']}/workout-plans/generate", headers=h).json()
    assert mine["id"] in {e["exercise_id"] for s in plan2["sessions"] for e in s["exercises"]}


def test_plan_access_rules(client, world):
    h, ht, hm = world.h["admin"], world.h["trainer"], world.h["member"]
    emp = client.post("/employees", json={"first_name": "T", "last_name": "P", "is_trainer": True, "user_id": str(world.users["trainer"].id)}, headers=h).json()
    mine = new_member(client, h, "Cliente", trainer_id=emp["id"])
    other = link_member(client, h, world.users["member"], "Socio")
    third = new_member(client, h, "Tercero")
    for m in (mine, other, third):
        client.put(f"/members/{m['id']}/sport-profile", json=PROFILE, headers=h)
    p_mine = client.post(f"/members/{mine['id']}/workout-plans/generate", headers=ht).json()
    assert client.post(f"/members/{third['id']}/workout-plans/generate", headers=ht).status_code == 201   # entrenador general
    p_other = client.post(f"/members/{other['id']}/workout-plans/generate", headers=h).json()
    p_third = client.post(f"/members/{third['id']}/workout-plans/generate", headers=h).json()
    assert client.get(f"/workout-plans/{p_mine['id']}", headers=ht).status_code == 200
    assert client.get(f"/workout-plans/{p_third['id']}", headers=ht).status_code == 200      # entrenador general
    assert client.get(f"/workout-plans/{p_other['id']}", headers=hm).status_code == 200          # la suya
    assert client.get(f"/workout-plans/{p_mine['id']}", headers=hm).status_code == 404           # la de otro socio
    assert client.get(f"/workout-plans/{p_mine['id']}", headers=world.h["admin_b"]).status_code == 404
    assert client.post(f"/members/{mine['id']}/workout-plans/generate", headers=hm).status_code == 403
    assert client.post(f"/workout-plans/{p_other['id']}/archive", headers=hm).status_code == 403
    assert client.post(f"/workout-plans/{p_mine['id']}/archive", headers=ht).json()["status"] == "archived"


def test_member_generates_own_plan(client, world):
    h, hm = world.h["admin"], world.h["member"]
    link_member(client, h, world.users["member"])
    assert client.post("/me/workout-plans/generate", headers=hm).status_code == 409           # sin perfil
    client.put("/me/sport-profile", json={**PROFILE, "days_per_week": 3, "experience_level": "beginner"}, headers=hm)
    plan = client.post("/me/workout-plans/generate", headers=hm).json()
    assert len(plan["sessions"]) == 3
    assert [p["id"] for p in client.get("/me/workout-plans", headers=hm).json()] == [plan["id"]]
    assert all(e["rir_target"] >= 2 for s in plan["sessions"] for e in s["exercises"])         # principiante: prudente
    assert client.get("/me/workout-plans", headers=world.h["trainer"]).status_code == 403


def test_mesocycle_generation_and_autoregulation(client, world):
    h, hm = world.h["admin"], world.h["member"]
    link_member(client, h, world.users["member"])
    client.put("/me/sport-profile", json={**PROFILE, "days_per_week": 3, "experience_level": "intermediate"}, headers=hm)
    plan = client.post("/me/workout-plans/generate", headers=hm).json()

    # 1. Obtener mesociclo periodizado de 5 semanas
    meso_res = client.get(f"/workout-plans/{plan['id']}/mesocycle?weeks=5", headers=hm)
    assert meso_res.status_code == 200
    meso = meso_res.json()
    assert meso["total_weeks"] == 5
    assert len(meso["weeks"]) == 5
    assert meso["weeks"][0]["phase_name"] == "intro"
    assert meso["weeks"][3]["phase_name"] == "intensification"
    assert meso["weeks"][4]["phase_name"] == "deload"

    # 2. Sin check-in diario, autoregulación devuelve null
    assert client.get("/me/autoregulation", headers=hm).json() is None

    # 3. Registrar check-in diario y consultar autoregulación
    chk = client.put("/me/recovery", json={
        "sleep_hours": 8.0,
        "sleep_quality": 4,
        "stress": 2,
        "soreness": 1,
        "energy": 4,
    }, headers=hm)
    assert chk.status_code == 200

    auto_res = client.get("/me/autoregulation", headers=hm)
    assert auto_res.status_code == 200
    auto = auto_res.json()
    assert auto is not None
    assert auto["readiness_band"] in ("optimal", "moderate", "low")
    assert auto["strategy"] in ("full_capacity", "standard", "reduced_volume", "active_recovery")
    assert len(auto["coach_advice"]) > 0


def _generate(client, h, **profile):
    m = new_member(client, h)
    assert client.put(f"/members/{m['id']}/sport-profile", json={**PROFILE, **profile}, headers=h).status_code == 200
    return client.post(f"/members/{m['id']}/workout-plans/generate", headers=h).json()


def test_session_minutes_changes_the_plan(client, world):
    h = world.h["admin"]
    short, long_ = _generate(client, h, session_minutes=60), _generate(client, h, session_minutes=90)
    total = lambda p: sum(s["est_minutes"] for s in p["sessions"])  # noqa: E731
    assert total(long_) > total(short) + 40
    assert all(s["est_minutes"] <= 90 for s in long_["sessions"]) and all(s["est_minutes"] <= 60 for s in short["sessions"])


def test_free_text_notes_protect_joints_and_are_explained(client, world):
    h = world.h["admin"]
    by_id = {e["id"]: e for e in client.get("/exercises?limit=300", headers=h).json()}
    free = _generate(client, h)
    noted = _generate(client, h, limitations_note="Operado de la rodilla hace un año, me molesta el hombro")
    used = lambda p: [by_id[e["exercise_id"]] for s in p["sessions"] for e in s["exercises"]]  # noqa: E731
    assert any({"knee", "shoulder"} & set(e["joint_stress"]) for e in used(free))
    assert not any({"knee", "shoulder"} & set(e["joint_stress"]) for e in used(noted))
    assert any(d["code"] == "limitations_note" for d in noted["rationale"])
    assert any("cirugía reciente" in w for w in noted["warnings"])  # «operado»: se remite al médico
    hint = _generate(client, h, limitations_note="Prefiero entrenar por la tarde")
    assert any("No se pudo interpretar" in w for w in hint["warnings"])


def test_reorder_plan_days(client, world):
    h, hm = world.h["admin"], world.h["member"]
    m = link_member(client, h, world.users["member"])
    client.put(f"/members/{m['id']}/sport-profile", json=PROFILE, headers=h)
    plan = client.post(f"/members/{m['id']}/workout-plans/generate", headers=h).json()
    ids = [s["id"] for s in plan["sessions"]]
    names = [s["name"] for s in plan["sessions"]]
    url = f"/workout-plans/{plan['id']}/sessions/order"
    new = [ids[1], ids[0], *ids[2:]]
    out = client.put(url, json={"session_ids": new}, headers=hm)          # el propio socio reordena su rutina
    assert out.status_code == 200, out.text
    got = out.json()["sessions"]
    assert [s["id"] for s in got] == new and [s["day_index"] for s in got] == list(range(1, len(ids) + 1))
    assert [s["name"] for s in got][:2] == [names[1], names[0]] and all(s["exercises"] for s in got)   # solo cambia el orden
    assert client.get(f"/workout-plans/{plan['id']}", headers=hm).json()["sessions"][0]["id"] == ids[1]
    # el entrenador/admin también puede; entradas inválidas se rechazan
    assert client.put(url, json={"session_ids": ids}, headers=h).status_code == 200
    for bad in ([ids[0]], [*ids, ids[0]], [*ids[:-1], "00000000-0000-0000-0000-000000000000"], []):
        assert client.put(url, json={"session_ids": bad}, headers=hm).status_code == 422, bad
    # otro gimnasio no ve la rutina; una archivada no se reordena
    assert client.put(url, json={"session_ids": ids}, headers=world.h["admin_b"]).status_code == 404
    client.post(f"/workout-plans/{plan['id']}/archive", headers=h)
    assert client.put(url, json={"session_ids": ids}, headers=hm).status_code == 409
