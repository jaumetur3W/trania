def new_member(client, h, **kw):
    r = client.post("/members", json={"first_name": "Ana", "last_name": "López", **kw}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def test_member_crud_and_soft_delete(client, world):
    h = world.h["admin"]
    m = new_member(client, h, email="ana@example.com", sex="female")
    assert m["status"] == "active" and m["gym_id"] == str(world.a.id)
    r = client.patch(f"/members/{m['id']}", json={"phone": "600", "status": "inactive"}, headers=h)
    assert r.json()["status"] == "inactive" and r.json()["left_at"] is not None
    assert client.delete(f"/members/{m['id']}", headers=h).status_code == 204
    assert client.get(f"/members/{m['id']}", headers=h).status_code == 404
    assert client.get("/members", headers=h).json() == []


def test_member_search_and_validation(client, world):
    h = world.h["admin"]
    new_member(client, h, email="ana@example.com")
    client.post("/members", json={"first_name": "Luis", "last_name": "Pérez"}, headers=h)
    assert [m["first_name"] for m in client.get("/members?q=luis", headers=h).json()] == ["Luis"]
    assert client.post("/members", json={"first_name": "X", "last_name": "Y", "sex": "otro"}, headers=h).status_code == 422
    assert client.post("/members", json={"first_name": "", "last_name": "Y"}, headers=h).status_code == 422


def test_members_tenant_isolation(client, world):
    m = new_member(client, world.h["admin"])
    hb = world.h["admin_b"]
    assert client.get("/members", headers=hb).json() == []
    for call in (client.get, client.delete):
        assert call(f"/members/{m['id']}", headers=hb).status_code == 404
    assert client.patch(f"/members/{m['id']}", json={"notes": "x"}, headers=hb).status_code == 404


def test_superadmin_needs_gym_id(client, world):
    h = world.h["root"]
    assert client.get("/members", headers=h).status_code == 422
    assert client.get(f"/members?gym_id={world.a.id}", headers=h).status_code == 200
    r = client.post(f"/members?gym_id={world.b.id}", json={"first_name": "Z", "last_name": "Z"}, headers=h)
    assert r.status_code == 201 and r.json()["gym_id"] == str(world.b.id)


def test_member_role_cannot_use_management_endpoints(client, world):
    h = world.h["member"]
    assert client.get("/members", headers=h).status_code == 403
    assert client.post("/members", json={"first_name": "A", "last_name": "B"}, headers=h).status_code == 403
    assert client.get("/employees", headers=h).status_code == 403
    assert client.get("/dashboard/summary", headers=h).status_code == 403


def test_employees_trainer_assignment_and_trainer_scope(client, world, db):
    h = world.h["admin"]
    emp = client.post("/employees", json={"first_name": "Tomás", "last_name": "R", "is_trainer": True,
                                          "specialties": ["fuerza"], "user_id": str(world.users["trainer"].id)}, headers=h)
    assert emp.status_code == 201, emp.text
    eid = emp.json()["id"]
    non_trainer = client.post("/employees", json={"first_name": "R", "last_name": "S"}, headers=h).json()
    mine = new_member(client, h, trainer_id=eid)
    other = new_member(client, h, first_name="Otro")
    assert client.post("/members", json={"first_name": "A", "last_name": "B", "trainer_id": non_trainer["id"]},
                       headers=h).status_code == 422
    ht = world.h["trainer"]
    ids = {m["id"] for m in client.get("/members", headers=ht).json()}
    assert ids == {mine["id"]}                                    # solo sus clientes
    assert client.get(f"/members/{other['id']}", headers=ht).status_code == 404
    assert client.patch(f"/members/{mine['id']}", json={"notes": "x"}, headers=ht).status_code == 403
    # al dejar de ser entrenador se desasignan sus clientes
    client.patch(f"/employees/{eid}", json={"is_trainer": False}, headers=h)
    assert client.get(f"/members/{mine['id']}", headers=h).json()["trainer_id"] is None


def test_employee_cross_tenant_user_link_rejected(client, world):
    r = client.post("/employees", json={"first_name": "A", "last_name": "B", "user_id": str(world.users["admin_b"].id)},
                    headers=world.h["admin"])
    assert r.status_code == 404


def test_member_user_link_requires_member_role(client, world):
    h = world.h["admin"]
    assert client.post("/members", json={"first_name": "A", "last_name": "B",
                                         "user_id": str(world.users["trainer"].id)}, headers=h).status_code == 422
    ok = client.post("/members", json={"first_name": "A", "last_name": "B",
                                       "user_id": str(world.users["member"].id)}, headers=h)
    assert ok.status_code == 201
    dup = client.post("/members", json={"first_name": "C", "last_name": "D",
                                        "user_id": str(world.users["member"].id)}, headers=h)
    assert dup.status_code == 409


def test_qr_rotation(client, world):
    h = world.h["admin"]
    m = new_member(client, h)
    old = client.get(f"/members/{m['id']}/qr", headers=h).json()["access_code"]
    new = client.post(f"/members/{m['id']}/qr/rotate", headers=h).json()["access_code"]
    assert old != new and len(new) >= 30


def test_member_self_profile_and_qr(client, world):
    h = world.h["admin"]
    m = client.post("/members", json={"first_name": "Yo", "last_name": "Mismo", "user_id": str(world.users["member"].id)}, headers=h).json()
    hm = world.h["member"]
    assert client.get("/me/member", headers=hm).json()["id"] == m["id"]
    code = client.get("/me/qr", headers=hm).json()["access_code"]
    assert code == client.get(f"/members/{m['id']}/qr", headers=h).json()["access_code"]
    assert client.get("/me/member", headers=world.h["trainer"]).status_code == 404   # sin ficha vinculada


def test_employee_work_schedule_and_fine_permissions(client, world):
    h = world.h["admin"]
    shifts = [
        {"day": 0, "name": "Lunes", "enabled": True, "start_time": "08:00", "end_time": "15:00"},
        {"day": 1, "name": "Martes", "enabled": True, "start_time": "08:00", "end_time": "15:00"},
        {"day": 2, "name": "Miércoles", "enabled": False, "start_time": "00:00", "end_time": "00:00"},
    ]
    perms = {"can_manage_classes": True, "can_manage_members": True, "can_view_reports": False}

    res = client.post("/employees", json={
        "first_name": "Carla",
        "last_name": "Vidal",
        "job_title": "Coordinadora",
        "is_trainer": True,
        "work_schedule": shifts,
        "fine_permissions": perms,
    }, headers=h)
    assert res.status_code == 201
    emp = res.json()
    assert emp["work_schedule"] == shifts
    assert emp["fine_permissions"] == perms

    # Actualizar horario
    new_shifts = [
        {"day": 0, "name": "Lunes", "enabled": True, "start_time": "14:00", "end_time": "22:00"},
    ]
    patch_res = client.patch(f"/employees/{emp['id']}", json={"work_schedule": new_shifts}, headers=h)
    assert patch_res.status_code == 200
    assert patch_res.json()["work_schedule"] == new_shifts
    assert patch_res.json()["fine_permissions"] == perms
