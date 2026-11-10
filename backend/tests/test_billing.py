from datetime import date, timedelta


def setup_member_plan(client, h, price=3000, days=30):
    m = client.post("/members", json={"first_name": "Ana", "last_name": "L"}, headers=h).json()
    p = client.post("/plans", json={"name": "Mensual", "price_cents": price, "duration_days": days}, headers=h)
    assert p.status_code == 201, p.text
    return m, p.json()


def test_plan_validation_and_tenant(client, world):
    h = world.h["admin"]
    assert client.post("/plans", json={"name": "X", "price_cents": -1, "duration_days": 30}, headers=h).status_code == 422
    assert client.post("/plans", json={"name": "X", "price_cents": 1, "duration_days": 0}, headers=h).status_code == 422
    _, p = setup_member_plan(client, h)
    assert client.get(f"/plans/{p['id']}", headers=world.h["admin_b"]).status_code == 404
    assert client.get("/plans", headers=world.h["member"]).status_code == 200       # el socio ve tarifas
    assert client.post("/plans", json={"name": "Y", "price_cents": 1, "duration_days": 1}, headers=world.h["member"]).status_code == 403


def test_membership_lifecycle(client, world):
    h = world.h["admin"]
    m, p = setup_member_plan(client, h, days=30)
    r = client.post("/memberships", json={"member_id": m["id"], "plan_id": p["id"]}, headers=h)
    assert r.status_code == 201
    ms = r.json()
    assert ms["status"] == "active" and ms["price_cents"] == 3000
    assert date.fromisoformat(ms["end_date"]) == date.today() + timedelta(days=29)
    # solapamiento rechazado
    assert client.post("/memberships", json={"member_id": m["id"], "plan_id": p["id"]}, headers=h).status_code == 409
    # cambiar precio del plan no altera la membresía existente
    client.patch(f"/plans/{p['id']}", json={"price_cents": 9999}, headers=h)
    assert client.get(f"/memberships/{ms['id']}", headers=h).json()["price_cents"] == 3000
    # renovación empieza al día siguiente del fin
    ren = client.post(f"/memberships/{ms['id']}/renew", headers=h).json()
    assert date.fromisoformat(ren["start_date"]) == date.fromisoformat(ms["end_date"]) + timedelta(days=1)
    assert ren["status"] == "upcoming" and ren["price_cents"] == 9999 and ren["renewed_from_id"] == ms["id"]
    # cancelar
    c = client.post(f"/memberships/{ms['id']}/cancel", headers=h).json()
    assert c["status"] == "cancelled"
    assert client.post(f"/memberships/{ms['id']}/cancel", headers=h).status_code == 409
    assert client.post(f"/memberships/{ms['id']}/renew", headers=h).status_code == 409


def test_membership_rejects_cross_tenant_refs_and_inactive(client, world):
    h = world.h["admin"]
    m, p = setup_member_plan(client, h)
    other_plan = client.post("/plans", json={"name": "B", "price_cents": 1, "duration_days": 1},
                             headers=world.h["admin_b"]).json()
    assert client.post("/memberships", json={"member_id": m["id"], "plan_id": other_plan["id"]}, headers=h).status_code == 404
    client.delete(f"/plans/{p['id']}", headers=h)
    assert client.post("/memberships", json={"member_id": m["id"], "plan_id": p["id"]}, headers=h).status_code == 409


def test_expired_membership_status_is_derived(client, world):
    h = world.h["admin"]
    m, p = setup_member_plan(client, h, days=10)
    start = (date.today() - timedelta(days=30)).isoformat()
    ms = client.post("/memberships", json={"member_id": m["id"], "plan_id": p["id"], "start_date": start}, headers=h).json()
    assert ms["status"] == "expired"


def test_payment_flow_refund_invoice_and_report(client, world):
    h = world.h["admin"]
    m, p = setup_member_plan(client, h, price=5000)
    ms = client.post("/memberships", json={"member_id": m["id"], "plan_id": p["id"]}, headers=h).json()
    pay = client.post("/payments", json={"member_id": m["id"], "membership_id": ms["id"], "method": "cash"}, headers=h)
    assert pay.status_code == 201 and pay.json()["amount_cents"] == 5000 and pay.json()["status"] == "paid"
    pid = pay.json()["id"]
    assert client.post(f"/payments/{pid}/refund", json={"amount_cents": 6000}, headers=h).status_code == 422
    assert client.post(f"/payments/{pid}/refund", json={"amount_cents": 1000}, headers=h).json()["refunded_cents"] == 1000
    assert client.post(f"/payments/{pid}/refund", headers=h).json()["refunded_cents"] == 5000   # resto
    assert client.post(f"/payments/{pid}/refund", json={"amount_cents": 1}, headers=h).status_code == 422
    inv = client.post(f"/payments/{pid}/invoice", json={"tax_rate_bp": 2100}, headers=h)
    assert inv.status_code == 201 and inv.json()["number"].endswith("-000001")
    assert client.post(f"/payments/{pid}/invoice", json={}, headers=h).status_code == 409
    pay2 = client.post("/payments", json={"member_id": m["id"], "amount_cents": 2000, "method": "card"}, headers=h).json()
    inv2 = client.post(f"/payments/{pay2['id']}/invoice", json={}, headers=h).json()
    assert inv2["number"].endswith("-000002")
    pend = client.post("/payments", json={"member_id": m["id"], "amount_cents": 700, "method": "transfer",
                                          "mark_paid": False}, headers=h).json()
    assert client.post(f"/payments/{pend['id']}/invoice", json={}, headers=h).status_code == 409   # no cobrado
    rep = client.get("/reports/revenue", headers=h).json()
    assert rep["paid_cents"] == 7000 and rep["refunded_cents"] == 5000 and rep["net_cents"] == 2000
    assert rep["pending_cents"] == 700 and rep["by_method"] == {"cash": 0, "card": 2000}
    assert client.post(f"/payments/{pend['id']}/pay", headers=h).json()["status"] == "paid"
    assert client.post(f"/payments/{pend['id']}/pay", headers=h).status_code == 409


def test_payment_validations_and_isolation(client, world):
    h = world.h["admin"]
    m, _ = setup_member_plan(client, h)
    assert client.post("/payments", json={"member_id": m["id"], "method": "cash"}, headers=h).status_code == 422
    assert client.post("/payments", json={"member_id": m["id"], "amount_cents": 0, "method": "cash"}, headers=h).status_code == 422
    assert client.post("/payments", json={"member_id": m["id"], "amount_cents": 5, "method": "bitcoin"}, headers=h).status_code == 422
    pay = client.post("/payments", json={"member_id": m["id"], "amount_cents": 5, "method": "cash"}, headers=h).json()
    hb = world.h["admin_b"]
    assert client.get(f"/payments/{pay['id']}", headers=hb).status_code == 404
    assert client.post(f"/payments/{pay['id']}/refund", headers=hb).status_code == 404
    assert client.get("/payments", headers=hb).json() == []
    assert client.post("/payments", json={"member_id": m["id"], "amount_cents": 5, "method": "cash"}, headers=hb).status_code == 404
    for hh in (world.h["trainer"], world.h["member"]):
        assert client.get("/payments", headers=hh).status_code == 403
        assert client.get("/reports/revenue", headers=hh).status_code == 403


def test_my_memberships_for_member_user(client, world):
    h = world.h["admin"]
    m = client.post("/members", json={"first_name": "A", "last_name": "B", "user_id": str(world.users["member"].id)}, headers=h).json()
    p = client.post("/plans", json={"name": "M", "price_cents": 1, "duration_days": 30}, headers=h).json()
    client.post("/memberships", json={"member_id": m["id"], "plan_id": p["id"]}, headers=h)
    mine = client.get("/me/memberships", headers=world.h["member"]).json()
    assert len(mine) == 1 and mine[0]["status"] == "active"
    assert client.get("/me/memberships", headers=world.h["trainer"]).json() == []


def test_member_can_schedule_and_revert_cancellation(client, world):
    h = world.h["admin"]
    m = client.post("/members", json={"first_name": "A", "last_name": "B", "user_id": str(world.users["member"].id)}, headers=h).json()
    p = client.post("/plans", json={"name": "Mensual", "price_cents": 3000, "duration_days": 30}, headers=h).json()
    membership = client.post("/memberships", json={"member_id": m["id"], "plan_id": p["id"]}, headers=h).json()

    cancel = client.post(f"/me/memberships/{membership['id']}/cancel", headers=world.h["member"])
    assert cancel.status_code == 200, cancel.text
    assert cancel.json()["status"] == "cancelling"
    assert cancel.json()["cancel_at_period_end"] is True
    assert cancel.json()["cancelled_at"] is not None
    assert client.post(f"/me/memberships/{membership['id']}/cancel", headers=world.h["member"]).status_code == 409

    code = client.get(f"/members/{m['id']}/qr", headers=h).json()["access_code"]
    assert client.post("/access/scan", json={"code": code}, headers=world.h["trainer"]).json()["granted"] is True

    resumed = client.post(f"/me/memberships/{membership['id']}/resume", headers=world.h["member"])
    assert resumed.status_code == 200, resumed.text
    assert resumed.json()["status"] == "active"
    assert resumed.json()["cancel_at_period_end"] is False
    assert resumed.json()["cancelled_at"] is None
    assert client.post(f"/me/memberships/{membership['id']}/resume", headers=world.h["member"]).status_code == 409
    assert client.post(f"/me/memberships/{membership['id']}/cancel", headers=world.h["trainer"]).status_code == 404
