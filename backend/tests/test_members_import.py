from app.core.plans_config import COMMERCIAL_PLANS, GYM_PLAN_TIERS
from app.modules.members.importer import _amount_cents, parse_members_csv


def test_glofox_style_headers_and_amounts():
    csv = (
        "First Name;Last Name;Email;Mobile Phone;Start Date;Amount;Payment Date\n"
        "Ana;Lopez;ANA@x.es;600123123;2024-03-05;49,90;2024-03-06\n"
    ).encode()
    result = parse_members_csv(csv)
    assert result.errors == []
    m = result.members[0]
    assert (m.first_name, m.last_name, m.email, m.phone) == ("Ana", "Lopez", "ana@x.es", "600123123")
    assert m.amount_cents == 4990
    assert m.joined_at.isoformat() == "2024-03-05"
    assert m.paid_at.isoformat() == "2024-03-06"


def test_full_name_column_and_invalid_rows_are_reported():
    csv = "name,email\nLuis Pérez Gil,bad-email\n,\n".encode()
    result = parse_members_csv(csv)
    assert [(m.first_name, m.last_name, m.email) for m in result.members] == [("Luis", "Pérez Gil", None)]
    assert len(result.errors) == 1  # email no válido; la fila vacía se ignora


def test_amount_formats():
    assert _amount_cents("1.250,00") == 125000
    assert _amount_cents("49.90") == 4990
    assert _amount_cents("49,90 €") == 4990
    assert _amount_cents("abc") is None
    assert _amount_cents("0") is None


def test_solo_plan_is_gym_tier_without_gym_management_features():
    solo = COMMERCIAL_PLANS["solo"]
    assert solo.price_cents == 3500
    assert solo.max_members == 30 and solo.max_trainers == 1
    assert "solo" in GYM_PLAN_TIERS
    for gym_module in ("classes", "billing", "qr", "scheduling"):
        assert gym_module not in solo.features
    assert "intelligence" in solo.features
