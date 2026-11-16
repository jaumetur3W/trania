from datetime import UTC, date, datetime, timedelta

import pytest

from app.models import Membership
from app.modules.reconciliation.parser import parse_bank_csv


def _member(client, h, name):
    return client.post("/members", json={"first_name": name, "last_name": "T"}, headers=h).json()


def _plan(client, h, price=3000):
    r = client.post("/plans", json={"name": "Mensual", "price_cents": price, "duration_days": 30}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def _membership(db, world, member_id, plan_id, start, end, status="active", cancelled_at=None):
    db.add(Membership(gym_id=world.a.id, member_id=member_id, plan_id=plan_id, category="access",
                      start_date=start, end_date=end, price_cents=3000, currency="EUR",
                      status=status, cancelled_at=cancelled_at))
    db.commit()


# ---------- parser ----------

def test_parser_amounts_dates_and_debits():
    text = "Fecha;Importe;Concepto;Referencia\n2026-11-10;1.234,56;ANA;R1\n10/11/2026;1,234.50;LUIS;\n11/11/2026;-12,00;COMPRA;\n"
    rows, debits = parse_bank_csv(text)
    assert debits == 1
    assert [r.amount_cents for r in rows] == [123456, 123450]
    assert rows[0].txn_date == date(2026, 11, 10) and rows[0].reference == "R1"
    assert rows[1].reference is None


def test_parser_rejects_missing_columns_and_bad_values():
    with pytest.raises(ValueError):
        parse_bank_csv("foo;bar\n1;2\n")
    with pytest.raises(ValueError):
        parse_bank_csv("fecha;importe\n2026-13-99;10\n")
    with pytest.raises(ValueError):
        parse_bank_csv("fecha;importe\n2026-11-10;abc\n")


# ---------- reconciliation API ----------

CSV = (
    "Fecha;Importe;Concepto;Referencia\n"
    "2026-11-10;30,00;TRANSF SOCIO TRF-123;TRF-123\n"
    "10/11/2026;50,00;INGRESO EFECTIVO;\n"
    "11/11/2026;-12,00;COMPRA;\n"
    "12/11/2026;99,99;OTRO;\n"
)


def test_import_matches_pending_transfers_and_is_idempotent(client, world):
    h = world.h["admin"]
    m = _member(client, h, "Ana")
    plan = _plan(client, h)
    p_ref = client.post("/payments", json={"member_id": m["id"], "amount_cents": 3000, "method": "transfer",
                                           "reference": "TRF-123", "mark_paid": False}, headers=h).json()
    p_noref = client.post("/payments", json={"member_id": m["id"], "amount_cents": 5000, "method": "other",
                                             "mark_paid": False}, headers=h).json()
    assert p_ref["status"] == "pending" and p_noref["status"] == "pending"
    assert plan["id"]

    r = client.post("/payments/reconciliation/import", json={"csv": CSV}, headers=h)
    assert r.status_code == 201, r.text
    assert r.json() == {"imported": 3, "duplicated": 0, "debits_skipped": 1, "matched": 2}

    paid = client.get("/payments?status=paid", headers=h).json()
    assert {p["id"] for p in paid} == {p_ref["id"], p_noref["id"]}

    again = client.post("/payments/reconciliation/import", json={"csv": CSV}, headers=h).json()
    assert again["imported"] == 0 and again["duplicated"] == 3

    unmatched = client.get("/payments/reconciliation?unmatched_only=true", headers=h).json()
    assert [t["amount_cents"] for t in unmatched] == [9999]


def test_manual_match_rules_and_tenant_isolation(client, world):
    h = world.h["admin"]
    m = _member(client, h, "Luis")
    client.post("/payments/reconciliation/import", json={"csv": CSV}, headers=h)
    txn = client.get("/payments/reconciliation?unmatched_only=true", headers=h).json()[0]
    wrong = client.post("/payments", json={"member_id": m["id"], "amount_cents": 1000, "method": "transfer",
                                           "mark_paid": False}, headers=h).json()
    assert client.post(f"/payments/reconciliation/{txn['id']}/match", json={"payment_id": wrong["id"]},
                       headers=h).status_code == 422
    right = client.post("/payments", json={"member_id": m["id"], "amount_cents": 9999, "method": "transfer",
                                           "mark_paid": False}, headers=h).json()
    ok = client.post(f"/payments/reconciliation/{txn['id']}/match", json={"payment_id": right["id"]}, headers=h)
    assert ok.status_code == 200 and ok.json()["matched_payment_id"] == right["id"]
    assert client.post(f"/payments/reconciliation/{txn['id']}/match", json={"payment_id": right["id"]},
                       headers=h).status_code == 409
    assert client.get("/payments/reconciliation", headers=world.h["admin_b"]).json() == []
    assert client.post("/payments/reconciliation/import", json={"csv": CSV},
                       headers=world.h["member"]).status_code == 403


def test_bad_csv_returns_422(client, world):
    r = client.post("/payments/reconciliation/import", json={"csv": "x;y\n1;2\n"}, headers=world.h["admin"])
    assert r.status_code == 422


# ---------- churn ----------

def test_churn_30d(client, world, db):
    h = world.h["admin"]
    plan = _plan(client, h)
    today = date.today()
    d30 = today - timedelta(days=30)
    lost = _member(client, h, "Perdido")
    kept = _member(client, h, "Renovado")
    early = _member(client, h, "Cancelado antes")
    _membership(db, world, lost["id"], plan["id"], d30 - timedelta(days=20), d30 + timedelta(days=5))
    _membership(db, world, kept["id"], plan["id"], d30 - timedelta(days=20), d30 + timedelta(days=5))
    _membership(db, world, kept["id"], plan["id"], today - timedelta(days=2), today + timedelta(days=28))
    old_cancel = datetime(d30.year, d30.month, d30.day, tzinfo=UTC) - timedelta(days=3)
    _membership(db, world, early["id"], plan["id"], d30 - timedelta(days=20), d30 + timedelta(days=5),
                status="cancelled", cancelled_at=old_cancel)
    s = client.get("/dashboard/summary", headers=h).json()
    assert s["churn_base_30d"] == 2
    assert s["churned_members_30d"] == 1
    assert s["churn_rate_30d"] == 50.0
