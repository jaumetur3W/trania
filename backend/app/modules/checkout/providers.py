"""Proveedores de pago online.

- StripeProvider: Stripe Checkout (página alojada por Stripe; TranIA nunca ve datos de tarjeta).
  Pensado para el MODO TEST de Stripe (claves `sk_test_...`, sin cuenta bancaria): ver docs/PAYMENTS.md.
  Cubierto por tests de la forma de las peticiones y de la verificación de firma del webhook.
  Soporta cobro único, suscripción recurrente, reembolsos y baja de suscripción.
- DevProvider: simulador local SOLO para desarrollo/pruebas (la configuración lo prohíbe en producción).
  No cobra nada: la pantalla de «pago» permite confirmar o rechazar manualmente.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import time
import uuid
from dataclasses import dataclass
from typing import Protocol

import httpx

from app.core.config import Settings, get_settings

STRIPE_API = "https://api.stripe.com/v1"
STRIPE_VERSION = "2024-06-20"  # fijada: los campos usados (invoice.payment_intent) no cambian con la cuenta
WEBHOOK_TOLERANCE_SECONDS = 300


@dataclass(frozen=True)
class ProviderSession:
    id: str
    url: str


class CheckoutProvider(Protocol):
    name: str

    def create_session(self, *, amount_cents: int, currency: str, description: str, success_url: str,
                       cancel_url: str, reference: str, customer_email: str | None,
                       recurring_days: int | None = None) -> ProviderSession: ...

    def refund(self, *, reference: str, amount_cents: int, idempotency_key: str) -> None: ...

    def set_cancel_at_period_end(self, subscription_id: str, cancel: bool) -> None: ...

    def cancel_subscription(self, subscription_id: str) -> None: ...


class DevProvider:
    name = "dev"

    def __init__(self, settings: Settings):
        self.base = settings.app_base_url.rstrip("/")

    def create_session(self, *, amount_cents, currency, description, success_url, cancel_url, reference, customer_email,
                       recurring_days=None):
        sid = f"dev_{uuid.uuid4().hex}"
        return ProviderSession(sid, f"{self.base}/checkout/dev/{reference}")  # la pantalla usa el id de compra

    def refund(self, *, reference, amount_cents, idempotency_key):
        return None  # el simulador no mueve dinero

    def set_cancel_at_period_end(self, subscription_id, cancel):
        return None

    def cancel_subscription(self, subscription_id):
        return None


class StripeProvider:
    name = "stripe"

    def __init__(self, settings: Settings, client: httpx.Client | None = None):
        self.key = settings.stripe_secret_key
        self.client = client or httpx.Client(timeout=15)

    def _call(self, method: str, path: str, *, data: dict | None = None, idem: str | None = None) -> dict:
        headers = {"Stripe-Version": STRIPE_VERSION}
        if idem:
            headers["Idempotency-Key"] = idem
        r = self.client.request(method, f"{STRIPE_API}{path}", data=data, auth=(self.key, ""), headers=headers)
        if r.status_code >= 400:
            raise RuntimeError(f"Stripe devolvió {r.status_code}")  # sin cuerpo: podría contener datos sensibles
        return r.json()

    def create_session(self, *, amount_cents, currency, description, success_url, cancel_url, reference, customer_email,
                       recurring_days=None):
        data = {
            "mode": "payment", "success_url": success_url, "cancel_url": cancel_url, "client_reference_id": reference,
            "line_items[0][quantity]": "1",
            "line_items[0][price_data][currency]": currency.lower(),
            "line_items[0][price_data][unit_amount]": str(amount_cents),
            "line_items[0][price_data][product_data][name]": description,
        }
        if recurring_days:  # suscripción: Stripe cobra cada `recurring_days` días hasta que se cancele
            data["mode"] = "subscription"
            data["line_items[0][price_data][recurring][interval]"] = "day"
            data["line_items[0][price_data][recurring][interval_count]"] = str(recurring_days)
        if customer_email:
            data["customer_email"] = customer_email
        body = self._call("POST", "/checkout/sessions", data=data, idem=f"trania-{reference}")
        return ProviderSession(body["id"], body["url"])

    def refund(self, *, reference, amount_cents, idempotency_key):
        """Reembolsa `amount_cents` del cobro `reference` (pi_... o, en suscripciones, la factura in_...)."""
        if reference.startswith("in_"):
            reference = self._call("GET", f"/invoices/{reference}").get("payment_intent") or ""
        if not reference.startswith("pi_"):
            raise RuntimeError("El pago no tiene un cobro de Stripe reembolsable")
        self._call("POST", "/refunds", data={"payment_intent": reference, "amount": str(amount_cents)},
                   idem=idempotency_key)

    def set_cancel_at_period_end(self, subscription_id, cancel):
        self._call("POST", f"/subscriptions/{subscription_id}",
                   data={"cancel_at_period_end": "true" if cancel else "false"})

    def cancel_subscription(self, subscription_id):
        self._call("DELETE", f"/subscriptions/{subscription_id}")


def get_provider() -> CheckoutProvider:
    s = get_settings()
    return StripeProvider(s) if s.payment_provider == "stripe" else DevProvider(s)


def verify_stripe_signature(payload: bytes, header: str | None, secret: str, now: float | None = None) -> dict:
    """Verifica `Stripe-Signature` (esquema v1: HMAC-SHA256 de "{t}.{payload}") y devuelve el evento.
    Lanza ValueError si falta, caduca (>5 min) o no coincide."""
    if not header:
        raise ValueError("Falta la firma")
    parts = dict(p.split("=", 1) for p in header.split(",") if "=" in p)
    try:
        ts = int(parts["t"])
    except (KeyError, ValueError):
        raise ValueError("Firma mal formada") from None
    sigs = [v for k, v in (p.split("=", 1) for p in header.split(",") if "=" in p) if k == "v1"]
    expected = hmac.new(secret.encode(), f"{ts}.".encode() + payload, hashlib.sha256).hexdigest()
    if not any(hmac.compare_digest(expected, s) for s in sigs):
        raise ValueError("Firma no válida")
    if abs((now if now is not None else time.time()) - ts) > WEBHOOK_TOLERANCE_SECONDS:
        raise ValueError("Firma caducada")
    return json.loads(payload)
