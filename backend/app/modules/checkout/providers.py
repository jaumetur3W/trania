"""Proveedores de pago online.

- StripeProvider: Stripe Checkout (página alojada por Stripe; TranIA nunca ve datos de tarjeta).
  NOTA: no verificado contra Stripe real (no hay claves en este entorno). Cubierto por tests de la
  forma de la petición y de la verificación de firma del webhook.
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
WEBHOOK_TOLERANCE_SECONDS = 300


@dataclass(frozen=True)
class ProviderSession:
    id: str
    url: str


class CheckoutProvider(Protocol):
    name: str

    def create_session(self, *, amount_cents: int, currency: str, description: str, success_url: str,
                       cancel_url: str, reference: str, customer_email: str | None) -> ProviderSession: ...


class DevProvider:
    name = "dev"

    def __init__(self, settings: Settings):
        self.base = settings.app_base_url.rstrip("/")

    def create_session(self, *, amount_cents, currency, description, success_url, cancel_url, reference, customer_email):
        sid = f"dev_{uuid.uuid4().hex}"
        return ProviderSession(sid, f"{self.base}/checkout/dev/{reference}")  # la pantalla usa el id de compra


class StripeProvider:
    name = "stripe"

    def __init__(self, settings: Settings, client: httpx.Client | None = None):
        self.key = settings.stripe_secret_key
        self.client = client or httpx.Client(timeout=15)

    def create_session(self, *, amount_cents, currency, description, success_url, cancel_url, reference, customer_email):
        data = {
            "mode": "payment",
            "success_url": success_url,
            "cancel_url": cancel_url,
            "client_reference_id": reference,
            "line_items[0][quantity]": "1",
            "line_items[0][price_data][currency]": currency.lower(),
            "line_items[0][price_data][unit_amount]": str(amount_cents),
            "line_items[0][price_data][product_data][name]": description,
        }
        if customer_email:
            data["customer_email"] = customer_email
        r = self.client.post(f"{STRIPE_API}/checkout/sessions", data=data, auth=(self.key, ""),
                             headers={"Idempotency-Key": f"trania-{reference}"})
        if r.status_code >= 400:
            raise RuntimeError(f"Stripe devolvió {r.status_code}")
        body = r.json()
        return ProviderSession(body["id"], body["url"])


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
