def _setup(client, world):
    h = world.h["admin"]
    client.post("/members", json={"first_name": "Yo", "last_name": "S", "user_id": str(world.users["member"].id)},
                headers=h)
    plan = client.post("/plans", json={"name": "Mensual", "price_cents": 3000, "duration_days": 30}, headers=h).json()
    return plan


def _toggle(client, world, who, enabled, gym=None):
    gym = gym or world.a
    return client.patch(f"/gyms/{gym.id}/online-payments", json={"enabled": enabled}, headers=world.h[who])


def test_online_payments_off_by_default_and_admin_decides(client, world):
    plan = _setup(client, world)
    assert client.get(f"/gyms/{world.a.id}", headers=world.h["admin"]).json()["online_payments_enabled"] is False
    r = client.post("/me/checkout", json={"plan_id": plan["id"]}, headers=world.h["member"])
    assert r.status_code == 403 and "no está activado" in r.json()["detail"]

    assert _toggle(client, world, "admin", True).json()["online_payments_enabled"] is True
    assert client.post("/me/checkout", json={"plan_id": plan["id"]}, headers=world.h["member"]).status_code == 201

    assert _toggle(client, world, "admin", False).json()["online_payments_enabled"] is False
    assert client.post("/me/checkout", json={"plan_id": plan["id"]}, headers=world.h["member"]).status_code == 403


def test_only_gym_admin_or_superadmin_can_toggle(client, world):
    _setup(client, world)
    assert _toggle(client, world, "member", True).status_code == 403
    assert _toggle(client, world, "trainer", True).status_code == 403
    assert _toggle(client, world, "admin_b", True).status_code == 404  # otro tenant: ni se revela
    assert _toggle(client, world, "root", True).status_code == 200
    assert _toggle(client, world, "admin", False).status_code == 200


def test_toggle_is_audited(client, world, db):
    from app.models import AuditLog
    _toggle(client, world, "admin", True)
    rows = db.query(AuditLog).filter(AuditLog.action == "gym.online_payments").all()
    assert rows and rows[-1].details == {"enabled": True}
