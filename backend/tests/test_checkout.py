import hashlib
import hmac
import json
import time
from datetime import date, timedelta

import httpx
import pytest

from app.core.config import Settings
from app.modules.checkout import providers
from app.modules.checkout import router as checkout_router
from app.modules.checkout.providers import StripeProvider, verify_stripe_signature

WH_SECRET = "whsec_test_secret_for_unit_tests"


def sign(payload: bytes, secret=WH_SECRET, ts=None):
    ts = ts or int(time.time())
    return f"t={ts},v1=" + hmac.new(secret.encode(), f"{ts}.".encode() + payload, hashlib.sha256).hexdigest()


@pytest.fixture
def shop(client, world):
    """Gimnasio A con un socio vinculado a la cuenta MEMBER y tres tarifas."""
    h = world.h["admin"]
    m = client.post("/members", json={"first_name": "Yo", "last_name": "Socio", "user_id": str(world.users["member"].id)}, headers=h).json()
    plans = {}
    for key, body in {"access": {"name": "Mensual", "price_cents": 3000, "duration_days": 30},
                      "classes": {"name": "Bono clases", "price_cents": 1500, "duration_days": 30, "category": "classes"},
                      "addon": {"name": "Taquilla", "price_cents": 500, "duration_days": 30, "category": "addon"},
                      "free": {"name": "Prueba", "price_cents": 0, "duration_days": 7}}.items():
        r = client.post("/plans", json=body, headers=h)
        assert r.status_code == 201, r.text
        plans[key] = r.json()
    assert client.patch(f"/gyms/{world.a.id}/online-payments", json={"enabled": True}, headers=h).status_code == 200
    return type("Shop", (), {"member": m, "plans": plans, "hm": world.h["member"], "ha": h})


def buy(client, shop, key="access"):
    r = client.post("/me/checkout", json={"plan_id": shop.plans[key]["id"]}, headers=shop.hm)
    assert r.status_code == 201, r.text
    return r.json()


def approve(client, shop, cid, ok=True):
    return client.post(f"/me/checkout/{cid}/simulate?approve={'true' if ok else 'false'}", headers=shop.hm)


def my_memberships(client, shop):
    return client.get("/me/memberships", headers=shop.hm).json()


# ------------------------------------------------------------------ flujo de compra (simulador)
def test_checkout_creates_membership_only_after_payment(client, shop):
    c = buy(client, shop)
    assert c["status"] == "open" and c["simulated"] is True and c["amount_cents"] == 3000
    assert my_memberships(client, shop) == []                      # nada se activa antes de pagar
    pays = client.get("/payments", headers=shop.ha).json()
    assert pays[0]["status"] == "pending" and pays[0]["method"] == "card"
    done = approve(client, shop, c["id"]).json()
    assert done["status"] == "completed"
    ms = my_memberships(client, shop)
    assert len(ms) == 1 and ms[0]["status"] == "active" and ms[0]["category"] == "access"
    pay = client.get("/payments", headers=shop.ha).json()[0]
    assert pay["status"] == "paid" and pay["membership_id"] == ms[0]["id"]
    # idempotente: confirmar otra vez no duplica
    approve(client, shop, c["id"])
    assert len(my_memberships(client, shop)) == 1


def test_rejected_payment_creates_nothing(client, shop):
    c = buy(client, shop)
    assert approve(client, shop, c["id"], ok=False).json()["status"] == "failed"
    assert my_memberships(client, shop) == []
    assert client.get("/payments", headers=shop.ha).json()[0]["status"] == "failed"


def test_buying_again_continues_after_current_period(client, shop):
    approve(client, shop, buy(client, shop)["id"])
    approve(client, shop, buy(client, shop)["id"])
    ms = sorted(my_memberships(client, shop), key=lambda m: m["start_date"])
    assert len(ms) == 2
    assert date.fromisoformat(ms[1]["start_date"]) == date.fromisoformat(ms[0]["end_date"]) + timedelta(days=1)


def test_pack_checkout_uses_gym_total_price_and_full_duration(client, shop):
    p = client.post("/plans", json={"name": "Pack trimestral", "price_cents": 8100, "duration_days": 90},
                    headers=shop.ha).json()
    checkout = client.post("/me/checkout", json={"plan_id": p["id"]}, headers=shop.hm).json()
    assert checkout["amount_cents"] == 8100
    approve(client, shop, checkout["id"])
    membership = my_memberships(client, shop)[0]
    assert membership["price_cents"] == 8100
    assert date.fromisoformat(membership["end_date"]) == date.today() + timedelta(days=89)


def test_checkout_reverses_scheduled_cancellation_for_next_period(client, shop):
    approve(client, shop, buy(client, shop)["id"])
    previous = my_memberships(client, shop)[0]
    scheduled = client.post(f"/me/memberships/{previous['id']}/cancel", headers=shop.hm)
    assert scheduled.status_code == 200 and scheduled.json()["status"] == "cancelling"

    approve(client, shop, buy(client, shop)["id"])
    memberships = sorted(my_memberships(client, shop), key=lambda m: m["start_date"])
    assert len(memberships) == 2
    assert memberships[0]["cancel_at_period_end"] is False
    assert memberships[0]["status"] == "active"
    assert date.fromisoformat(memberships[1]["start_date"]) == date.fromisoformat(memberships[0]["end_date"]) + timedelta(days=1)


def test_multiple_subscriptions_of_different_categories(client, shop):
    for k in ("access", "classes", "addon"):
        approve(client, shop, buy(client, shop, k)["id"])
    cats = sorted(m["category"] for m in my_memberships(client, shop))
    assert cats == ["access", "addon", "classes"]


def test_checkout_validations(client, shop, world):
    hm = shop.hm
    assert client.post("/me/checkout", json={"plan_id": shop.plans["free"]["id"]}, headers=hm).status_code == 422
    other = client.post("/plans", json={"name": "X", "price_cents": 100, "duration_days": 1}, headers=world.h["admin_b"]).json()
    assert client.post("/me/checkout", json={"plan_id": other["id"]}, headers=hm).status_code == 404
    client.delete(f"/plans/{shop.plans['classes']['id']}", headers=shop.ha)
    assert client.post("/me/checkout", json={"plan_id": shop.plans["classes"]["id"]}, headers=hm).status_code == 404
    # el personal no compra online; una cuenta sin ficha tampoco
    for who in ("admin", "trainer"):
        assert client.post("/me/checkout", json={"plan_id": shop.plans["access"]["id"]}, headers=world.h[who]).status_code == 403


def test_user_without_member_record_cannot_checkout(client, world, make_user, auth):
    from app.core.permissions import Role
    make_user("solo@example.com", Role.MEMBER, world.a)
    h = auth("solo@example.com")
    p = client.post("/plans", json={"name": "M", "price_cents": 100, "duration_days": 1}, headers=world.h["admin"]).json()
    assert client.post("/me/checkout", json={"plan_id": p["id"]}, headers=h).status_code == 403


def test_cannot_touch_someone_elses_checkout(client, shop, world, make_user, auth):
    from app.core.permissions import Role
    c = buy(client, shop)
    u = make_user("otro@example.com", Role.MEMBER, world.a)
    client.post("/members", json={"first_name": "O", "last_name": "T", "user_id": str(u.id)}, headers=shop.ha)
    ho = auth("otro@example.com")
    assert client.get(f"/me/checkout/{c['id']}", headers=ho).status_code == 404
    assert client.post(f"/me/checkout/{c['id']}/simulate", headers=ho).status_code == 404


def test_addon_does_not_grant_gym_entry(client, shop, world):
    approve(client, shop, buy(client, shop, "addon")["id"])
    code = client.get(f"/members/{shop.member['id']}/qr", headers=shop.ha).json()["access_code"]
    r = client.post("/access/scan", json={"code": code}, headers=world.h["trainer"]).json()
    assert r["granted"] is False and r["reason"] == "no_valid_membership"
    approve(client, shop, buy(client, shop, "classes")["id"])          # un bono de clases sí abre la puerta
    assert client.post("/access/scan", json={"code": code}, headers=world.h["trainer"]).json()["granted"] is True


def test_same_category_overlap_still_rejected_by_staff(client, shop):
    h = shop.ha
    body = {"member_id": shop.member["id"], "plan_id": shop.plans["access"]["id"]}
    assert client.post("/memberships", json=body, headers=h).status_code == 201
    assert client.post("/memberships", json=body, headers=h).status_code == 409
    other = {"member_id": shop.member["id"], "plan_id": shop.plans["classes"]["id"]}
    assert client.post("/memberships", json=other, headers=h).status_code == 201   # otra categoría: permitido


# ------------------------------------------------------------------ Stripe
def test_stripe_session_request_shape():
    seen = {}

    def handler(request: httpx.Request):
        seen["url"], seen["body"], seen["auth"] = str(request.url), request.content.decode(), request.headers["authorization"]
        seen["idem"] = request.headers["idempotency-key"]
        return httpx.Response(200, json={"id": "cs_test_1", "url": "https://checkout.stripe.com/c/pay/cs_test_1"})

    s = Settings(payment_provider="stripe", stripe_secret_key="sk_test_x", stripe_webhook_secret="whsec_x")
    prov = StripeProvider(s, httpx.Client(transport=httpx.MockTransport(handler)))
    out = prov.create_session(amount_cents=3000, currency="EUR", description="Mensual", success_url="https://a/ok",
                              cancel_url="https://a/no", reference="ref-1", customer_email="a@b.com")
    assert out.id == "cs_test_1" and out.url.startswith("https://checkout.stripe.com")
    assert seen["url"] == "https://api.stripe.com/v1/checkout/sessions" and seen["auth"].startswith("Basic ")
    assert "unit_amount%5D=3000" in seen["body"] and "currency%5D=eur" in seen["body"] and "mode=payment" in seen["body"]
    assert seen["idem"] == "trania-ref-1"
    assert "card" not in seen["body"].lower()          # nunca se envían ni piden datos de tarjeta


def test_stripe_error_does_not_leak_details():
    prov = StripeProvider(Settings(payment_provider="stripe", stripe_secret_key="sk_x", stripe_webhook_secret="w"),
                          httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(401, json={"error": {"message": "Invalid API Key sk_x"}}))))
    with pytest.raises(RuntimeError) as e:
        prov.create_session(amount_cents=1, currency="EUR", description="d", success_url="u", cancel_url="c", reference="r", customer_email=None)
    assert "sk_x" not in str(e.value)


def test_signature_verification():
    payload = json.dumps({"a": 1}).encode()
    assert verify_stripe_signature(payload, sign(payload), WH_SECRET) == {"a": 1}
    for bad in (None, "", "garbage", sign(payload, "otro-secreto"), sign(payload + b"x"), sign(payload, ts=int(time.time()) - 3600)):
        with pytest.raises(ValueError):
            verify_stripe_signature(payload, bad, WH_SECRET)


@pytest.fixture
def stripe_mode(monkeypatch):
    s = Settings(env="test", payment_provider="stripe", stripe_secret_key="sk_test_x", stripe_webhook_secret=WH_SECRET,
                 jwt_secret="test-secret-test-secret-test-secret-123456")
    monkeypatch.setattr(checkout_router, "get_settings", lambda: s)
    monkeypatch.setattr(providers, "get_settings", lambda: s)
    return s


def stripe_buy(client, shop, app, stripe_session_id="cs_test_abc"):
    class Fake:
        name = "stripe"
        def create_session(self, **kw):
            return providers.ProviderSession(stripe_session_id, f"https://checkout.stripe.com/{stripe_session_id}")
    app.dependency_overrides[providers.get_provider] = lambda: Fake()
    try:
        return buy(client, shop)
    finally:
        app.dependency_overrides.clear()


def post_event(client, event, secret=WH_SECRET, header=None):
    payload = json.dumps(event).encode()
    return client.post("/webhooks/stripe", content=payload, headers={"Stripe-Signature": header or sign(payload, secret)})


def completed(sid, amount=3000, status="paid"):
    return {"type": "checkout.session.completed", "data": {"object": {"id": sid, "payment_status": status, "amount_total": amount, "payment_intent": "pi_123"}}}


def test_webhook_completes_purchase_and_is_idempotent(client, shop, stripe_mode):
    from app.main import app
    c = stripe_buy(client, shop, app)
    assert c["simulated"] is False and c["checkout_url"].startswith("https://checkout.stripe.com")
    assert post_event(client, completed("cs_test_abc")).status_code == 200
    assert post_event(client, completed("cs_test_abc")).status_code == 200      # reintento de Stripe
    ms = my_memberships(client, shop)
    assert len(ms) == 1
    pay = client.get("/payments", headers=shop.ha).json()[0]
    assert pay["status"] == "paid"
    assert client.get(f"/me/checkout/{c['id']}", headers=shop.hm).json()["status"] == "completed"


def test_webhook_rejects_bad_signature_and_ignores_unpaid_or_unknown(client, shop, stripe_mode):
    from app.main import app
    stripe_buy(client, shop, app)
    assert post_event(client, completed("cs_test_abc"), secret="falso").status_code == 400
    assert client.post("/webhooks/stripe", content=b"{}").status_code == 400
    post_event(client, completed("cs_test_abc", status="unpaid"))
    post_event(client, completed("cs_desconocida"))
    assert my_memberships(client, shop) == []


def test_webhook_amount_mismatch_never_activates(client, shop, stripe_mode):
    from app.main import app
    c = stripe_buy(client, shop, app)
    post_event(client, completed("cs_test_abc", amount=1))
    assert my_memberships(client, shop) == []
    assert client.get(f"/me/checkout/{c['id']}", headers=shop.hm).json()["status"] == "failed"


def test_webhook_expired_session(client, shop, stripe_mode):
    from app.main import app
    c = stripe_buy(client, shop, app)
    post_event(client, {"type": "checkout.session.expired", "data": {"object": {"id": "cs_test_abc"}}})
    assert client.get(f"/me/checkout/{c['id']}", headers=shop.hm).json()["status"] == "expired"


def test_simulation_and_webhook_disabled_in_the_wrong_mode(client, shop, stripe_mode):
    from app.main import app
    c = stripe_buy(client, shop, app)
    assert approve(client, shop, c["id"]).status_code == 403                 # sin simulador con Stripe
    assert my_memberships(client, shop) == []


def test_webhook_404_in_dev_mode(client):
    assert client.post("/webhooks/stripe", content=b"{}").status_code == 404


def test_config_guards():
    with pytest.raises(ValueError):
        Settings(env="production", jwt_secret="x" * 40, payment_provider="dev")
    with pytest.raises(ValueError):
        Settings(payment_provider="stripe")
    Settings(env="production", jwt_secret="x" * 40, payment_provider="stripe", stripe_secret_key="a", stripe_webhook_secret="b")
