from datetime import UTC, datetime, timedelta


def mk_member(client, h, name="Ana", user=None, with_plan=True):
    body = {"first_name": name, "last_name": "L"}
    if user:
        body["user_id"] = str(user.id)
    m = client.post("/members", json=body, headers=h).json()
    if with_plan:
        plan = client.post("/plans", json={"name": f"P{name}", "price_cents": 1, "duration_days": 60}, headers=h).json()
        r = client.post("/memberships", json={"member_id": m["id"], "plan_id": plan["id"]}, headers=h)
        assert r.status_code == 201
    return m


def mk_session(client, h, capacity=2, room_capacity=10, start=None, **kw):
    cls = client.post("/classes", json={"name": f"Yoga{capacity}{start}"}, headers=h).json()
    room = client.post("/rooms", json={"name": f"Sala{capacity}{start}", "capacity": room_capacity}, headers=h).json()
    start = start or (datetime.now(UTC) + timedelta(hours=3))
    r = client.post("/schedules", json={"class_id": cls["id"], "room_id": room["id"], "starts_at": start.isoformat(),
                                        "capacity": capacity, **kw}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def book(client, h, sid, member_id=None):
    return client.post(f"/schedules/{sid}/bookings", json={"member_id": member_id} if member_id else {}, headers=h)


def test_schedule_validation_and_room_conflicts(client, world):
    h = world.h["admin"]
    s = mk_session(client, h, capacity=5, room_capacity=5)
    assert s["ends_at"] and s["booked_count"] == 0
    cls = client.post("/classes", json={"name": "Otra"}, headers=h).json()
    start = datetime.now(UTC) + timedelta(hours=3, minutes=10)
    base = {"class_id": cls["id"], "room_id": s["room_id"], "starts_at": start.isoformat(), "capacity": 3}
    assert client.post("/schedules", json=base, headers=h).status_code == 409                 # sala ocupada
    far = {**base, "starts_at": (start + timedelta(days=1)).isoformat(), "capacity": 99}
    assert client.post("/schedules", json=far, headers=h).status_code == 422                 # supera la sala
    naive = {**base, "starts_at": "2030-01-01T10:00:00"}
    assert client.post("/schedules", json=naive, headers=h).status_code == 422               # sin zona horaria
    other_cls = client.post("/classes", json={"name": "Z"}, headers=world.h["admin_b"]).json()
    assert client.post("/schedules", json={**base, "class_id": other_cls["id"]}, headers=h).status_code == 404


def test_booking_capacity_waitlist_and_promotion(client, world):
    h = world.h["admin"]
    s = mk_session(client, h, capacity=2)
    ms = [mk_member(client, h, n) for n in ("A", "B", "C")]
    assert [book(client, h, s["id"], m["id"]).json()["status"] for m in ms] == ["booked", "booked", "waitlist"]
    assert book(client, h, s["id"], ms[0]["id"]).status_code == 409                          # duplicada
    listing = client.get("/schedules", headers=h).json()
    assert listing[0]["booked_count"] == 2 and listing[0]["waitlist_count"] == 1
    bookings = client.get(f"/schedules/{s['id']}/bookings", headers=h).json()
    first = next(b for b in bookings if b["member_id"] == ms[0]["id"])
    assert client.delete(f"/bookings/{first['id']}", headers=h).json()["status"] == "cancelled"
    after = {b["member_id"]: b["status"] for b in client.get(f"/schedules/{s['id']}/bookings", headers=h).json()}
    assert after == {ms[1]["id"]: "booked", ms[2]["id"]: "booked"}                           # C ascendida
    assert client.delete(f"/bookings/{first['id']}", headers=h).status_code == 409
    again = book(client, h, s["id"], ms[0]["id"])                                            # puede reservar de nuevo
    assert again.status_code == 201 and again.json()["status"] == "waitlist"


def test_booking_requires_valid_membership_and_future_session(client, world):
    h = world.h["admin"]
    s = mk_session(client, h)
    no_plan = mk_member(client, h, "Sin", with_plan=False)
    assert book(client, h, s["id"], no_plan["id"]).status_code == 409
    past = mk_session(client, h, start=datetime.now(UTC) - timedelta(hours=2))
    ok = mk_member(client, h, "Ok")
    assert book(client, h, past["id"], ok["id"]).status_code == 409
    assert book(client, h, s["id"]).status_code == 422                                       # personal sin member_id


def test_booking_window_is_five_days(client, world):
    h = world.h["admin"]
    m = mk_member(client, h, "Ventana")
    near = mk_session(client, h, start=datetime.now(UTC) + timedelta(days=4, hours=20))
    far = mk_session(client, h, start=datetime.now(UTC) + timedelta(days=6))
    assert book(client, h, near["id"], m["id"]).status_code == 201
    r = book(client, h, far["id"], m["id"])
    assert r.status_code == 409 and "5 días" in r.json()["detail"]


def test_member_self_service_booking(client, world):
    h, hm = world.h["admin"], world.h["member"]
    mine = mk_member(client, h, "Yo", user=world.users["member"])
    other = mk_member(client, h, "Otro")
    s = mk_session(client, h, capacity=3)
    assert book(client, hm, s["id"], other["id"]).status_code == 403                         # no por otros
    r = book(client, hm, s["id"])
    assert r.status_code == 201 and r.json()["member_id"] == mine["id"]
    assert len(client.get("/me/bookings", headers=hm).json()) == 1
    other_b = book(client, h, s["id"], other["id"]).json()
    assert client.delete(f"/bookings/{other_b['id']}", headers=hm).status_code == 404       # no cancela ajenas
    assert client.delete(f"/bookings/{r.json()['id']}", headers=hm).status_code == 200
    assert client.get(f"/schedules/{s['id']}/bookings", headers=hm).status_code == 403


def test_booking_tenant_isolation(client, world):
    h = world.h["admin"]
    s = mk_session(client, h)
    m = mk_member(client, h)
    hb = world.h["admin_b"]
    assert book(client, hb, s["id"], m["id"]).status_code == 404
    b = book(client, h, s["id"], m["id"]).json()
    assert client.delete(f"/bookings/{b['id']}", headers=hb).status_code == 404
    assert client.get("/schedules", headers=hb).json() == []


def test_cancel_schedule_cancels_bookings(client, world):
    h = world.h["admin"]
    s = mk_session(client, h)
    m = mk_member(client, h)
    book(client, h, s["id"], m["id"])
    assert client.post(f"/schedules/{s['id']}/cancel", headers=h).json()["status"] == "cancelled"
    assert client.get(f"/schedules/{s['id']}/bookings", headers=h).json() == []
    assert book(client, h, s["id"], m["id"]).status_code == 409


def test_attendance_only_for_booked_members(client, world):
    h, ht = world.h["admin"], world.h["trainer"]
    s = mk_session(client, h, capacity=1)
    a, b = mk_member(client, h, "A"), mk_member(client, h, "B")
    book(client, h, s["id"], a["id"])
    book(client, h, s["id"], b["id"])                                                         # lista de espera
    assert client.post(f"/schedules/{s['id']}/attendance", json={"member_id": a["id"]}, headers=ht).status_code == 201
    assert client.post(f"/schedules/{s['id']}/attendance", json={"member_id": a["id"]}, headers=ht).status_code == 409
    assert client.post(f"/schedules/{s['id']}/attendance", json={"member_id": b["id"]}, headers=ht).status_code == 409
    assert len(client.get(f"/schedules/{s['id']}/attendance", headers=h).json()) == 1
    assert client.post(f"/schedules/{s['id']}/attendance", json={"member_id": a["id"]},
                       headers=world.h["member"]).status_code == 403


def test_access_scan_granted_denied_and_logs(client, world):
    h, ht = world.h["admin"], world.h["trainer"]
    ok = mk_member(client, h, "Ok")
    nope = mk_member(client, h, "Nope", with_plan=False)
    code = lambda m: client.get(f"/members/{m['id']}/qr", headers=h).json()["access_code"]  # noqa: E731
    r = client.post("/access/scan", json={"code": code(ok)}, headers=ht).json()
    assert r["granted"] is True and r["member_name"] == "Ok L"
    r = client.post("/access/scan", json={"code": code(nope)}, headers=ht).json()
    assert r == {"granted": False, "reason": "no_valid_membership", "member_id": nope["id"], "member_name": "Nope L"}
    assert client.post("/access/scan", json={"code": "inventado"}, headers=ht).json()["reason"] == "unknown_code"
    # la salida siempre se concede aunque no haya membresía
    assert client.post("/access/scan", json={"code": code(nope), "direction": "out"}, headers=ht).json()["granted"] is True
    # el código de otro gimnasio no vale
    assert client.post("/access/scan", json={"code": code(ok)}, headers=world.h["admin_b"]).json()["reason"] == "unknown_code"
    logs = client.get("/access/logs", headers=h).json()
    assert len(logs) == 4 and {entry["result"] for entry in logs} == {"granted", "denied"}
    assert client.get("/access/logs", headers=ht).status_code == 403                          # trainer no ve logs
    assert client.post("/access/scan", json={"code": code(ok)}, headers=world.h["member"]).status_code == 403


def test_access_denied_after_rotation_cancel_or_baja(client, world):
    h, ht = world.h["admin"], world.h["trainer"]
    m = mk_member(client, h)
    old = client.get(f"/members/{m['id']}/qr", headers=h).json()["access_code"]
    client.post(f"/members/{m['id']}/qr/rotate", headers=h)
    assert client.post("/access/scan", json={"code": old}, headers=ht).json()["reason"] == "unknown_code"
    new = client.get(f"/members/{m['id']}/qr", headers=h).json()["access_code"]
    assert client.post("/access/scan", json={"code": new}, headers=ht).json()["granted"] is True
    ms = client.get("/memberships", headers=h).json()[0]
    client.post(f"/memberships/{ms['id']}/cancel", headers=h)
    assert client.post("/access/scan", json={"code": new}, headers=ht).json()["reason"] == "no_valid_membership"


def test_facilities_events_drive_availability(client, world):
    h = world.h["admin"]
    room = client.post("/rooms", json={"name": "Peso libre", "capacity": 30}, headers=h).json()
    assert client.post("/rooms", json={"name": "Peso libre", "capacity": 5}, headers=h).status_code == 409
    eq = client.post("/equipment", json={"name": "Prensa", "category": "machine", "room_id": room["id"]}, headers=h)
    assert eq.status_code == 201 and eq.json()["status"] == "available"
    eid = eq.json()["id"]
    assert client.post("/equipment", json={"name": "X", "category": "nave"}, headers=h).status_code == 422
    assert client.post("/equipment", json={"name": "X", "category": "bench", "room_id": room["id"]},
                       headers=world.h["admin_b"]).status_code == 404
    client.post(f"/equipment/{eid}/events", json={"kind": "breakdown", "description": "cable roto"}, headers=h)
    assert client.get("/equipment?status=out_of_order", headers=h).json()[0]["id"] == eid
    client.post(f"/equipment/{eid}/events", json={"kind": "repaired"}, headers=h)
    assert client.get("/equipment?status=available", headers=h).json()[0]["id"] == eid
    assert len(client.get(f"/equipment/{eid}/events", headers=h).json()) == 2
    assert client.get(f"/equipment/{eid}/events", headers=world.h["admin_b"]).status_code == 404
    assert client.get("/equipment", headers=world.h["trainer"]).status_code == 200            # lectura sí
    assert client.post("/rooms", json={"name": "N", "capacity": 1}, headers=world.h["trainer"]).status_code == 403


def test_facility_names_are_editable_and_unique_per_gym(client, world):
    h = world.h["admin"]
    room = client.post("/rooms", json={"name": "Zona de fuerza", "capacity": 20}, headers=h).json()
    assert client.patch(f"/rooms/{room['id']}", json={"name": "  Sala Fuerza  "}, headers=h).json()["name"] == "Sala Fuerza"
    assert client.post("/rooms", json={"name": "sala fuerza", "capacity": 10}, headers=h).status_code == 409

    first = client.post("/equipment", json={"name": "Polea izquierda", "category": "pulley"}, headers=h)
    second = client.post("/equipment", json={"name": "Polea derecha", "category": "pulley"}, headers=h)
    assert first.status_code == second.status_code == 201
    first_id, second_id = first.json()["id"], second.json()["id"]
    assert client.patch(f"/equipment/{first_id}", json={"name": "Polea central"}, headers=h).json()["name"] == "Polea central"
    duplicate = client.patch(f"/equipment/{second_id}", json={"name": "POLEA CENTRAL"}, headers=h)
    assert duplicate.status_code == 409
    assert client.post("/equipment", json={"name": " polea CENTRAL ", "category": "pulley"}, headers=h).status_code == 409


def test_dashboard_summary(client, world):
    h = world.h["admin"]
    m = mk_member(client, h, "Ana")
    pay = client.post("/payments", json={"member_id": m["id"], "amount_cents": 4000, "method": "cash"}, headers=h).json()
    client.post(f"/payments/{pay['id']}/refund", json={"amount_cents": 1000}, headers=h)
    client.post("/payments", json={"member_id": m["id"], "amount_cents": 500, "method": "cash", "mark_paid": False}, headers=h)
    code = client.get(f"/members/{m['id']}/qr", headers=h).json()["access_code"]
    client.post("/access/scan", json={"code": code}, headers=world.h["trainer"])
    s = mk_session(client, h)
    book(client, h, s["id"], m["id"])
    d = client.get("/dashboard/summary", headers=h).json()
    assert d["members_active"] == 1 and d["new_members_30d"] == 1 and d["active_memberships"] == 1
    assert d["revenue_month_cents"] == 3000 and d["pending_payments_cents"] == 500
    assert d["occupancy_now"] == 1 and d["upcoming_sessions_7d"] == 1 and d["bookings_upcoming"] == 1
    assert d["recent_activity"]
    assert client.get("/dashboard/summary", headers=world.h["admin_b"]).json()["members_total"] == 0


def test_dashboard_trends(client, world):
    h = world.h["admin"]
    m = mk_member(client, h, "Ana")
    client.post("/payments", json={"member_id": m["id"], "amount_cents": 4000, "method": "cash"}, headers=h)
    t = client.get("/dashboard/trends?months=3", headers=h).json()
    assert len(t) == 3 and t[-1]["revenue_cents"] == 4000 and t[-1]["new_members"] == 1 and t[0]["revenue_cents"] == 0
    assert client.get("/dashboard/trends", headers=world.h["member"]).status_code == 403
