from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo


def mk_trainer(client, h, name="Tomás", user=None):
    body = {"first_name": name, "last_name": "Prof", "is_trainer": True}
    if user:
        body["user_id"] = str(user.id)
    r = client.post("/employees", json=body, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def mk_class(client, h, name="Spinning", **kw):
    r = client.post("/classes", json={"name": name, "default_capacity": 10, **kw}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def sess(client, h, cls, start, **kw):
    return client.post("/schedules", json={"class_id": cls["id"], "starts_at": start.isoformat(), **kw}, headers=h)


def future(hours=24):
    return (datetime.now(UTC) + timedelta(hours=hours)).replace(minute=0, second=0, microsecond=0)


def test_class_default_teacher_is_inherited_by_sessions(client, world):
    h = world.h["admin"]
    t = mk_trainer(client, h)
    c = mk_class(client, h, default_trainer_id=t["id"])
    assert c["default_trainer_id"] == t["id"]
    s = sess(client, h, c, future()).json()
    assert s["trainer_id"] == t["id"]
    other = mk_trainer(client, h, "Otra")
    s2 = sess(client, h, c, future(48), trainer_id=other["id"]).json()
    assert s2["trainer_id"] == other["id"]                       # se puede sustituir en una sesión


def test_teacher_must_be_an_active_trainer_of_the_same_gym(client, world):
    h = world.h["admin"]
    plain = client.post("/employees", json={"first_name": "A", "last_name": "B"}, headers=h).json()
    assert client.post("/classes", json={"name": "X", "default_trainer_id": plain["id"]}, headers=h).status_code == 422
    foreign = mk_trainer(client, world.h["admin_b"], "Ajeno")
    assert client.post("/classes", json={"name": "Y", "default_trainer_id": foreign["id"]}, headers=h).status_code == 404


def test_teacher_cannot_be_double_booked(client, world):
    h = world.h["admin"]
    t = mk_trainer(client, h)
    c1, c2 = mk_class(client, h, "A"), mk_class(client, h, "B")
    start = future()
    assert sess(client, h, c1, start, trainer_id=t["id"]).status_code == 201
    r = sess(client, h, c2, start + timedelta(minutes=30), trainer_id=t["id"])
    assert r.status_code == 409 and "profesor" in r.json()["detail"]
    assert sess(client, h, c2, start + timedelta(hours=2), trainer_id=t["id"]).status_code == 201


def test_update_session_teacher_room_capacity_with_conflicts(client, world):
    h = world.h["admin"]
    t1, t2 = mk_trainer(client, h, "Uno"), mk_trainer(client, h, "Dos")
    c = mk_class(client, h)
    start = future()
    a = sess(client, h, c, start, trainer_id=t1["id"]).json()
    b = sess(client, h, mk_class(client, h, "B"), start, trainer_id=t2["id"]).json()
    assert client.patch(f"/schedules/{a['id']}", json={"trainer_id": t2["id"]}, headers=h).status_code == 409
    r = client.patch(f"/schedules/{b['id']}", json={"starts_at": (start + timedelta(hours=3)).isoformat()}, headers=h)
    assert r.status_code == 200
    assert client.patch(f"/schedules/{a['id']}", json={"trainer_id": t2["id"]}, headers=h).json()["trainer_id"] == t2["id"]
    assert client.patch(f"/schedules/{a['id']}", json={"trainer_id": None}, headers=h).json()["trainer_id"] is None


def test_capacity_rules_and_waitlist_promotion_on_increase(client, world):
    h = world.h["admin"]
    c = mk_class(client, h, default_capacity=1)
    s = sess(client, h, c, future()).json()
    ms = []
    for n in ("A", "B"):
        m = client.post("/members", json={"first_name": n, "last_name": "L"}, headers=h).json()
        plan = client.post("/plans", json={"name": f"P{n}", "price_cents": 1, "duration_days": 90}, headers=h).json()
        client.post("/memberships", json={"member_id": m["id"], "plan_id": plan["id"]}, headers=h)
        client.post(f"/schedules/{s['id']}/bookings", json={"member_id": m["id"]}, headers=h)
        ms.append(m)
    assert client.patch(f"/schedules/{s['id']}", json={"capacity": 1}, headers=h).json()["waitlist_count"] == 1
    up = client.patch(f"/schedules/{s['id']}", json={"capacity": 2}, headers=h).json()
    assert up["booked_count"] == 2 and up["waitlist_count"] == 0           # la lista de espera asciende
    assert client.patch(f"/schedules/{s['id']}", json={"capacity": 1}, headers=h).status_code == 409


def test_cannot_edit_past_or_cancelled_sessions_and_tenant_isolation(client, world):
    h = world.h["admin"]
    c = mk_class(client, h)
    s = sess(client, h, c, future()).json()
    assert client.patch(f"/schedules/{s['id']}", json={"capacity": 5}, headers=world.h["admin_b"]).status_code == 404
    assert client.patch(f"/schedules/{s['id']}", json={"capacity": 5}, headers=world.h["trainer"]).status_code == 403
    client.post(f"/schedules/{s['id']}/cancel", headers=h)
    assert client.patch(f"/schedules/{s['id']}", json={"capacity": 5}, headers=h).status_code == 409


def test_recurring_series_uses_local_gym_time_across_dst(client, world):
    h = world.h["admin"]
    c = mk_class(client, h)
    # el domingo 26/10/2031 en Europa/Madrid cambia el horario de verano a invierno
    start = date(2031, 10, 20)
    r = client.post("/schedules/recurring", json={"class_id": c["id"], "weekdays": [0], "start_date": start.isoformat(),
                                                  "weeks": 2, "start_time": "18:30:00", "capacity": 8}, headers=h)
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["created"] == 2
    tz = ZoneInfo("Europe/Madrid")
    local = [datetime.fromisoformat(s["starts_at"]).astimezone(tz) for s in body["sessions"]]
    assert [(x.weekday(), x.hour, x.minute) for x in local] == [(0, 18, 30), (0, 18, 30)]
    assert {s["capacity"] for s in body["sessions"]} == {8}
    listing = client.get("/schedules?date_from=2031-10-01T00:00:00Z", headers=h).json()
    assert len(listing) == 2


def test_recurring_is_all_or_nothing_on_conflict(client, world):
    h = world.h["admin"]
    t = mk_trainer(client, h)
    c = mk_class(client, h, default_trainer_id=t["id"])
    other = mk_class(client, h, "Otra")
    first_monday = date(2031, 11, 3)
    madrid = ZoneInfo("Europe/Madrid")
    blocker = datetime.combine(first_monday + timedelta(days=7), datetime.min.time().replace(hour=19), tzinfo=madrid)
    assert sess(client, h, other, blocker.astimezone(UTC), trainer_id=t["id"]).status_code == 201
    r = client.post("/schedules/recurring", json={"class_id": c["id"], "weekdays": [0], "start_date": first_monday.isoformat(),
                                                  "weeks": 3, "start_time": "19:00:00"}, headers=h)
    assert r.status_code == 409
    assert len(client.get("/schedules?date_from=2031-01-01T00:00:00Z", headers=h).json()) == 1    # solo el bloqueador


def test_recurring_validation(client, world):
    h = world.h["admin"]
    c = mk_class(client, h)
    base = {"class_id": c["id"], "start_date": "2031-11-03", "weeks": 1, "start_time": "10:00:00"}
    assert client.post("/schedules/recurring", json={**base, "weekdays": [7]}, headers=h).status_code == 422
    assert client.post("/schedules/recurring", json={**base, "weekdays": [1, 1]}, headers=h).status_code == 422
    assert client.post("/schedules/recurring", json={**base, "weekdays": []}, headers=h).status_code == 422
    assert client.post("/schedules/recurring", json={**base, "weekdays": [1], "weeks": 99}, headers=h).status_code == 422
    nocap = mk_class(client, h, "Sin aforo", default_capacity=None)
    assert client.post("/schedules/recurring", json={**base, "class_id": nocap["id"], "weekdays": [1]}, headers=h).status_code == 422
    past = {**base, "start_date": "2020-01-06", "weekdays": [0]}
    assert client.post("/schedules/recurring", json=past, headers=h).status_code == 422          # nada en el pasado
    assert client.post("/schedules/recurring", json={**base, "weekdays": [1]}, headers=world.h["trainer"]).status_code == 403


def test_reassign_trainer_moves_future_sessions_atomically(client, world):
    h = world.h["admin"]
    old, new = mk_trainer(client, h, "Viejo"), mk_trainer(client, h, "Nuevo")
    c = mk_class(client, h, default_trainer_id=old["id"])
    s1, s2 = sess(client, h, c, future(24)).json(), sess(client, h, c, future(48)).json()
    r = client.post(f"/classes/{c['id']}/reassign-trainer", json={"trainer_id": new["id"]}, headers=h)
    assert r.status_code == 200 and r.json()["default_trainer_id"] == new["id"]
    assert {s["trainer_id"] for s in client.get("/schedules", headers=h).json()} == {new["id"]}
    # conflicto en una sesión => no cambia ninguna
    other = mk_class(client, h, "Otra")
    sess(client, h, other, future(48), trainer_id=old["id"])
    r = client.post(f"/classes/{c['id']}/reassign-trainer", json={"trainer_id": old["id"]}, headers=h)
    assert r.status_code == 409
    assert {s["trainer_id"] for s in client.get("/schedules", headers=h).json() if s["class_id"] == c["id"]} == {new["id"]}
    assert s1 and s2


def test_trainer_sees_only_own_teaching(client, world):
    h, ht = world.h["admin"], world.h["trainer"]
    mine = mk_trainer(client, h, "Yo", user=world.users["trainer"])
    other = mk_trainer(client, h, "Otro")
    c = mk_class(client, h)
    sess(client, h, c, future(24), trainer_id=mine["id"])
    sess(client, h, c, future(48), trainer_id=other["id"])
    assert len(client.get("/me/teaching", headers=ht).json()) == 1
    assert len(client.get(f"/employees/{mine['id']}/schedule", headers=ht).json()) == 1
    assert client.get(f"/employees/{other['id']}/schedule", headers=ht).status_code == 404
    assert len(client.get(f"/employees/{other['id']}/schedule", headers=h).json()) == 1
    assert client.get(f"/employees/{mine['id']}/schedule", headers=world.h["admin_b"]).status_code == 404
