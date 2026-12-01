import uuid
from datetime import UTC, date, datetime, timedelta

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select

from app.core import audit
from app.core.config import get_settings
from app.core.deps import DbSession, require
from app.core.permissions import Permission
from app.core.tenancy import member_of
from app.models import (
    CheckoutSession,
    Gym,
    GymPlanHistory,
    GymSaaSInvoice,
    Member,
    Membership,
    MembershipPlan,
    Payment,
    User,
)
from app.modules.checkout.providers import CheckoutProvider, get_provider, verify_stripe_signature
from app.modules.memberships.logic import end_date_for, has_overlap, latest_end
from app.modules.personal.service import is_personal_space, move_personal_space_to_gym

router = APIRouter(tags=["checkout"])


class CheckoutIn(BaseModel):
    plan_id: uuid.UUID
    recurring: bool = False  # renovar automáticamente cada periodo (solo con Stripe)


class CheckoutOut(BaseModel):
    id: uuid.UUID
    status: str
    provider: str
    checkout_url: str | None
    plan_id: uuid.UUID
    amount_cents: int
    currency: str
    simulated: bool
    recurring: bool = False


def _out(c: CheckoutSession, p: Payment) -> CheckoutOut:
    return CheckoutOut(id=c.id, status=c.status, provider=c.provider, checkout_url=c.checkout_url, plan_id=c.plan_id,
                       amount_cents=p.amount_cents, currency=p.currency, simulated=c.provider == "dev",
                       recurring=c.recurring)


def fulfill(db, c: CheckoutSession, *, reference: str | None, amount_cents: int | None = None,
            subscription_id: str | None = None) -> bool:
    """Marca el pago como cobrado y crea la membresía. Idempotente: un webhook repetido no duplica nada.
    Devuelve True si esta llamada hizo la activación."""
    c = db.scalar(select(CheckoutSession).where(CheckoutSession.id == c.id).with_for_update())
    if c.status != "open":
        return False  # completada, caducada (intento reemplazado) o fallida
    pay = db.get(Payment, c.payment_id)
    if amount_cents is not None and amount_cents != pay.amount_cents:
        c.status, pay.status = "failed", "failed"  # nunca activar si el importe cobrado no coincide
        audit.record(db, action="checkout.amount_mismatch", entity_type="checkout", entity_id=c.id, gym_id=c.gym_id,
                     details={"expected": pay.amount_cents, "received": amount_cents})
        return False
    plan = db.get(MembershipPlan, c.plan_id)
    member = db.get(Member, c.member_id)
    if member.status == "inactive" and member.user_id is not None:  # alta autónoma: el pago confirma la unión al gimnasio
        owner = db.get(User, member.user_id)
        # Sin gimnasio, o ya socio de otro (una cuenta puede estar en varios): entra como socio activo y su gimnasio
        # activo pasa a ser este, que es el que acaba de contratar.
        member.status, member.joined_at = "active", date.today()
        owner.gym_id = c.gym_id
        db.flush()
        db.refresh(owner)
        audit.record(db, action="member.self_joined", entity_type="member", entity_id=member.id,
                     actor_user_id=owner.id, gym_id=c.gym_id)
    elif member.user_id is not None and member.gym_id != c.gym_id:  # alta de quien entrenaba en su espacio personal
        owner = db.get(User, member.user_id)
        if owner is not None and is_personal_space(owner):
            move_personal_space_to_gym(db, owner, member, c.gym_id)
    today = date.today()
    for existing in db.scalars(
        select(Membership).where(
            Membership.member_id == c.member_id,
            Membership.category == plan.category,
            Membership.status == "active",
            Membership.cancel_at_period_end.is_(True),
        )
    ):
        existing.cancel_at_period_end = False
        existing.cancelled_at = None
    prev_end = latest_end(db, c.member_id, plan.category)
    start = max(today, prev_end + timedelta(days=1)) if prev_end else today  # renovar = continuar tras la vigente
    end = end_date_for(start, plan.duration_days)
    if has_overlap(db, c.member_id, plan.category, start, end):  # no debería ocurrir; protege el invariante
        start = max(start, (latest_end(db, c.member_id, plan.category) or start) + timedelta(days=1))
        end = end_date_for(start, plan.duration_days)
    ms = Membership(gym_id=c.gym_id, member_id=c.member_id, plan_id=plan.id, category=plan.category,
                    start_date=start, end_date=end, price_cents=pay.amount_cents, currency=pay.currency)
    db.add(ms)
    db.flush()
    pay.status, pay.paid_at, pay.membership_id = "paid", datetime.now(UTC), ms.id
    pay.reference = reference or pay.reference
    c.status, c.membership_id = "completed", ms.id
    if c.recurring and subscription_id:
        c.provider_subscription_id = subscription_id
    audit.record(db, action="checkout.completed", entity_type="checkout", entity_id=c.id, gym_id=c.gym_id,
                 details={"membership_id": str(ms.id), "provider": c.provider})
    return True


def renew_subscription(db, c: CheckoutSession, *, reference: str, amount_cents: int) -> bool:
    """Un ciclo posterior de una suscripción recurrente ha sido cobrado: registra el pago y encadena la membresía.
    Idempotente por `reference` (id de la factura de Stripe). Devuelve True si renovó."""
    if c.status != "completed" or not c.recurring:
        return False
    if db.scalar(select(Payment.id).where(Payment.gym_id == c.gym_id, Payment.reference == reference)):
        return False  # reintento del webhook
    plan = db.get(MembershipPlan, c.plan_id)
    if amount_cents != plan.price_cents:  # el precio de la tarifa cambió o importe inesperado: no activar sin revisar
        audit.record(db, action="checkout.renewal_amount_mismatch", entity_type="checkout", entity_id=c.id,
                     gym_id=c.gym_id, details={"expected": plan.price_cents, "received": amount_cents})
        return False
    prev_end = latest_end(db, c.member_id, plan.category)
    start = max(date.today(), prev_end + timedelta(days=1)) if prev_end else date.today()
    ms = Membership(gym_id=c.gym_id, member_id=c.member_id, plan_id=plan.id, category=plan.category, start_date=start,
                    end_date=end_date_for(start, plan.duration_days), price_cents=amount_cents, currency=plan.currency)
    db.add(ms)
    db.flush()
    db.add(Payment(gym_id=c.gym_id, member_id=c.member_id, membership_id=ms.id, amount_cents=amount_cents,
                   currency=plan.currency, method="card", status="paid", paid_at=datetime.now(UTC),
                   reference=reference, concept=f"Renovación automática: {plan.name}"))
    audit.record(db, action="checkout.renewed", entity_type="checkout", entity_id=c.id, gym_id=c.gym_id,
                 details={"membership_id": str(ms.id), "invoice": reference})
    return True


def subscription_for_membership(db, m: Membership) -> CheckoutSession | None:
    """Suscripción recurrente de Stripe activa que alimenta las renovaciones de esta categoría del socio."""
    return db.scalar(select(CheckoutSession).where(
        CheckoutSession.member_id == m.member_id, CheckoutSession.recurring.is_(True),
        CheckoutSession.provider_subscription_id.is_not(None), CheckoutSession.status == "completed",
    ).join(MembershipPlan, MembershipPlan.id == CheckoutSession.plan_id).where(MembershipPlan.category == m.category)
        .order_by(CheckoutSession.created_at.desc()).limit(1))


def create_checkout(db, user: User, member, plan: MembershipPlan, provider: CheckoutProvider,
                    recurring: bool = False) -> CheckoutOut:
    """Crea el cobro pendiente y la sesión del proveedor para `member` y `plan` (ya validados por el llamador)."""
    recurring = recurring and provider.name == "stripe"  # el simulador no tiene ciclos
    gym = db.get(Gym, plan.gym_id)
    base = get_settings().app_base_url.rstrip("/")
    cid = uuid.uuid4()
    session = provider.create_session(
        amount_cents=plan.price_cents, currency=plan.currency, description=f"{plan.name} · {gym.name}",
        success_url=f"{base}/checkout/result?checkout={cid}", cancel_url=f"{base}/checkout/result?checkout={cid}&cancelled=1",
        reference=str(cid), customer_email=user.email, recurring_days=plan.duration_days if recurring else None)
    pay = Payment(gym_id=plan.gym_id, member_id=member.id, amount_cents=plan.price_cents, currency=plan.currency,
                  method="card", status="pending", concept=f"Compra online: {plan.name}", reference=session.id)
    db.add(pay)
    db.flush()
    c = CheckoutSession(id=cid, gym_id=plan.gym_id, member_id=member.id, plan_id=plan.id, payment_id=pay.id,
                        provider=provider.name, provider_session_id=session.id, checkout_url=session.url,
                        recurring=recurring)
    db.add(c)
    audit.record(db, action="checkout.start", entity_type="checkout", entity_id=cid, actor_user_id=user.id,
                 gym_id=plan.gym_id, details={"plan_id": str(plan.id), "provider": provider.name})
    db.commit()
    return _out(c, pay)


@router.post("/me/checkout", response_model=CheckoutOut, status_code=201)
def start_checkout(body: CheckoutIn, db: DbSession, user: User = Depends(require(Permission.CHECKOUT_SELF)),
                   provider: CheckoutProvider = Depends(get_provider)) -> CheckoutOut:
    """El socio inicia la compra online de una tarifa de su gimnasio."""
    member = member_of(db, user)
    if member is None or member.status != "active" or user.gym_id is None:
        raise HTTPException(403, "Tu cuenta no está vinculada a un socio activo")
    plan = db.get(MembershipPlan, body.plan_id)
    if plan is None or plan.gym_id != member.gym_id or not plan.is_active:
        raise HTTPException(404, "Tarifa no encontrada")
    if plan.price_cents <= 0:
        raise HTTPException(422, "Esta tarifa no requiere pago online")
    if not db.get(Gym, member.gym_id).online_payments_enabled:
        raise HTTPException(403, "El pago online no está activado en este gimnasio")
    return create_checkout(db, user, member, plan, provider, recurring=body.recurring)


def _mine(db, user: User, checkout_id: uuid.UUID) -> CheckoutSession:
    c = db.get(CheckoutSession, checkout_id)
    # La ficha del pago puede ser la de OTRO gimnasio (quien entrena por su cuenta se está uniendo a uno): se comprueba
    # que la ficha es suya, no que sea la de su gimnasio actual.
    member = db.get(Member, c.member_id) if c is not None else None
    if member is None or member.user_id != user.id or member.deleted_at is not None:
        raise HTTPException(404, "Compra no encontrada")
    return c


@router.get("/me/checkout/{checkout_id}", response_model=CheckoutOut)
def checkout_status(checkout_id: uuid.UUID, db: DbSession,
                    user: User = Depends(require(Permission.CHECKOUT_SELF))) -> CheckoutOut:
    c = _mine(db, user, checkout_id)
    return _out(c, db.get(Payment, c.payment_id))


@router.post("/me/checkout/{checkout_id}/simulate", response_model=CheckoutOut)
def simulate(checkout_id: uuid.UUID, db: DbSession, approve: bool = True,
             user: User = Depends(require(Permission.CHECKOUT_SELF))) -> CheckoutOut:
    """SOLO modo simulador (desarrollo): confirma o rechaza el pago sin cobrar nada."""
    s = get_settings()
    c = _mine(db, user, checkout_id)
    if c.provider != "dev" or s.payment_provider != "dev" or s.env == "production":
        raise HTTPException(403, "La simulación solo existe con el proveedor de desarrollo")
    if c.status == "open":
        if approve:
            fulfill(db, c, reference=f"sim_{c.provider_session_id}")
        else:
            c.status = "failed"
            db.get(Payment, c.payment_id).status = "failed"
    db.commit()
    return _out(c, db.get(Payment, c.payment_id))


@router.post("/webhooks/stripe", include_in_schema=False)
async def stripe_webhook(request: Request, db: DbSession,
                         stripe_signature: str | None = Header(default=None, alias="Stripe-Signature")) -> dict:
    s = get_settings()
    if s.payment_provider != "stripe":
        raise HTTPException(404, "No encontrado")
    payload = await request.body()
    try:
        event = verify_stripe_signature(payload, stripe_signature, s.stripe_webhook_secret)
    except ValueError:
        raise HTTPException(400, "Firma no válida") from None
    obj = event.get("data", {}).get("object", {})
    c = db.scalar(select(CheckoutSession).where(CheckoutSession.provider == "stripe",
                                                CheckoutSession.provider_session_id == obj.get("id")))
    if c is not None:
        if event.get("type") == "checkout.session.completed" and obj.get("payment_status") == "paid":
            fulfill(db, c, reference=obj.get("payment_intent") or obj.get("invoice"),
                    amount_cents=obj.get("amount_total"), subscription_id=obj.get("subscription"))
        elif event.get("type") == "checkout.session.expired" and c.status == "open":
            c.status = "expired"
            db.get(Payment, c.payment_id).status = "failed"
        db.commit()
        return {"received": True}

    # 1b. Eventos de suscripciones recurrentes (se identifican por el id de suscripción, no de sesión)
    if event.get("type", "").startswith(("invoice.", "customer.subscription.")):
        sub_id = obj.get("subscription") if event["type"].startswith("invoice.") else obj.get("id")
        sub = db.scalar(select(CheckoutSession).where(CheckoutSession.provider == "stripe",
                                                      CheckoutSession.provider_subscription_id == sub_id)) if sub_id else None
        if sub is not None:
            if event["type"] == "invoice.paid" and obj.get("billing_reason") == "subscription_cycle":
                renew_subscription(db, sub, reference=obj.get("id"), amount_cents=obj.get("amount_paid") or 0)
            elif event["type"] == "invoice.payment_failed":
                audit.record(db, action="checkout.renewal_failed", entity_type="checkout", entity_id=sub.id,
                             gym_id=sub.gym_id, details={"invoice": obj.get("id")})
            elif event["type"] == "customer.subscription.deleted":
                sub.recurring = False
                audit.record(db, action="checkout.subscription_ended", entity_type="checkout", entity_id=sub.id,
                             gym_id=sub.gym_id)
            db.commit()
        return {"received": True}

    # 2. Comprobar si es un intento de pago de suscripción SaaS del gimnasio
    inv = db.scalar(select(GymSaaSInvoice).where(GymSaaSInvoice.payment_method == "card",
                                                 GymSaaSInvoice.reference == obj.get("id")))
    if inv is not None and inv.status == "pending":
        if event.get("type") == "checkout.session.completed" and obj.get("payment_status") == "paid":
            gym = db.get(Gym, inv.gym_id)
            if gym:
                old_tier = gym.plan_tier
                now = datetime.now(UTC)
                gym.plan_tier = inv.plan_tier
                gym.plan_status = "active"
                gym.plan_started_at = now
                gym.plan_expires_at = now + timedelta(days=30)
                gym.plan_price_cents = inv.amount_cents
                gym.plan_cancel_at_period_end = False
                gym.plan_pending_downgrade = None

                inv.status = "paid"
                inv.paid_at = now
                inv.reference = obj.get("payment_intent") or inv.reference

                history = GymPlanHistory(
                    gym_id=gym.id,
                    from_tier=old_tier,
                    to_tier=inv.plan_tier,
                    changed_by_user_id=None,
                    reason="checkout_payment",
                    notes=f"Stripe Checkout webhook completado ({obj.get('payment_intent')})",
                )
                db.add(history)
                audit.record(
                    db,
                    action="gym.subscription_activated",
                    entity_type="gym",
                    entity_id=gym.id,
                    gym_id=gym.id,
                    details={"from_tier": old_tier, "to_tier": inv.plan_tier, "provider": "stripe"},
                )
        elif event.get("type") == "checkout.session.expired":
            inv.status = "failed"
        db.commit()
        return {"received": True}

    return {"received": True}
