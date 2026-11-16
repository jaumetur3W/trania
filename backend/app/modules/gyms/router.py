import re
import unicodedata
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.core import audit
from app.core.config import get_settings
from app.core.deps import (
    CurrentUser,
    DbSession,
    can_access_gym,
    has_permission,
    is_superadmin,
    require,
)
from app.core.permissions import Permission, Role
from app.core.plans_config import COMMERCIAL_PLANS, GYM_PLAN_TIERS, get_plan_definition
from app.core.plans_guard import get_gym_plan_usage
from app.core.security import hash_password
from app.models import Equipment, Gym, GymPlanHistory, GymSaaSInvoice, Role as RoleModel, Room, User
from app.modules.checkout.providers import CheckoutProvider, get_provider
from app.modules.gyms.schemas import (
    GymCreate,
    GymOut,
    GymPlanHistoryOut,
    GymSaaSInvoiceOut,
    GymSubscriptionDetailOut,
    GymUpdate,
    OnlinePaymentsUpdate,
    PlanTierUpdate,
    PlanUsageOut,
    SaaSCheckoutIn,
    SaaSCheckoutOut,
    SaaSDowngradeIn,
)

router = APIRouter(prefix="/gyms", tags=["gyms"])

SUPERADMIN_ONLY_FIELDS = {"slug", "is_active"}
ROOM_CAPACITY = 20
EQUIPMENT_COUNTS = {
    "pulleys": ("Polea", "pulley"),
    "benches": ("Banco", "bench"),
    "barbells": ("Barra", "barbell"),
    "dumbbells": ("Mancuerna", "dumbbell"),
    "machines": ("Máquina", "machine"),
    "accessories": ("Accesorio", "accessory"),
}


def _unique_slug(db: DbSession, name: str) -> str:
    normalized = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode("ascii").lower()
    base = re.sub(r"[^a-z0-9]+", "-", normalized).strip("-")[:80].strip("-") or "gimnasio"
    slug = base
    suffix = 2
    while db.scalar(select(Gym.id).where(Gym.slug == slug)) is not None:
        ending = f"-{suffix}"
        slug = f"{base[:80 - len(ending)].rstrip('-')}{ending}"
        suffix += 1
    return slug


def _get_visible_gym(db: DbSession, user: User, gym_id: uuid.UUID) -> Gym:
    gym = db.get(Gym, gym_id)
    # 404 (no 403) para no revelar la existencia de gimnasios de otros tenants.
    if gym is None or not can_access_gym(user, gym.id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Gimnasio no encontrado")
    return gym


@router.post("", response_model=GymOut, status_code=status.HTTP_201_CREATED)
def create_gym(
    body: GymCreate, db: DbSession, user: User = Depends(require(Permission.GYMS_CREATE))
) -> Gym:
    counts = body.model_dump(include=set(EQUIPMENT_COUNTS) | {"additional_rooms"})
    gym = Gym(
        **body.model_dump(exclude=set(EQUIPMENT_COUNTS) | {"additional_rooms", "admin_password"}),
        slug=_unique_slug(db, body.name),
    )
    db.add(gym)
    try:
        db.flush()
        # Unidades mínimas del gimnasio: 1 sala principal
        main_room = Room(gym_id=gym.id, name="Sala principal", capacity=ROOM_CAPACITY)
        db.add(main_room)
        db.flush()
        db.add_all(
            Room(gym_id=gym.id, name=f"Sala {number}", capacity=ROOM_CAPACITY)
            for number in range(2, counts["additional_rooms"] + 2)
        )
        db.add_all(
            Equipment(
                gym_id=gym.id,
                room_id=main_room.id,
                name=f"{label} {number}",
                category=category,
            )
            for field, (label, category) in EQUIPMENT_COUNTS.items()
            for number in range(1, counts[field] + 1)
        )
        db.flush()

        # Unidades mínimas del gimnasio: 1 administrador admin@<slug>.trania
        admin_email = f"admin@{gym.slug}.trania"
        role_id = db.scalar(select(RoleModel.id).where(RoleModel.name == Role.ADMIN.value))
        admin_password = body.admin_password or "TraniaAdmin123!"
        admin_user = User(
            gym_id=gym.id,
            role_id=role_id,
            email=admin_email,
            password_hash=hash_password(admin_password),
            first_name="Admin",
            last_name=gym.name,
            is_active=True,
        )
        db.add(admin_user)
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Ya existe un gimnasio con ese nombre o identificador"
        ) from exc
    audit.record(db, action="gym.create", entity_type="gym", entity_id=gym.id,
                 actor_user_id=user.id, gym_id=gym.id)
    db.commit()
    return gym


@router.get("", response_model=list[GymOut])
def list_gyms(db: DbSession, user: CurrentUser) -> list[Gym]:
    if is_superadmin(user):
        # Los espacios personales son privados de cada persona: no se listan como gimnasios
        return list(db.scalars(select(Gym).where(Gym.kind == "gym").order_by(Gym.name)))
    return [user.gym] if user.gym else []


@router.get("/{gym_id}", response_model=GymOut)
def get_gym(gym_id: uuid.UUID, db: DbSession, user: CurrentUser) -> Gym:
    return _get_visible_gym(db, user, gym_id)


@router.patch("/{gym_id}", response_model=GymOut)
def update_gym(gym_id: uuid.UUID, body: GymUpdate, db: DbSession, user: CurrentUser) -> Gym:
    gym = _get_visible_gym(db, user, gym_id)
    changes = body.model_dump(exclude_unset=True)
    if not is_superadmin(user):
        if not has_permission(user, Permission.GYMS_UPDATE_OWN):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Permiso insuficiente")
        if changes.keys() & SUPERADMIN_ONLY_FIELDS:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, "Solo SUPERADMIN puede cambiar slug o estado"
            )
    for k, v in changes.items():
        setattr(gym, k, v)
    if "is_active" in changes:
        gym.deactivated_at = None if changes["is_active"] else datetime.now(UTC)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Ya existe un gimnasio con ese nombre o identificador"
        ) from None
    audit.record(db, action="gym.update", entity_type="gym", entity_id=gym.id,
                 actor_user_id=user.id, gym_id=gym.id, details={"fields": sorted(changes)})
    db.commit()
    return gym


@router.get("/{gym_id}/plan-usage", response_model=PlanUsageOut)
def get_plan_usage(gym_id: uuid.UUID, db: DbSession, user: CurrentUser) -> dict:
    gym = _get_visible_gym(db, user, gym_id)
    return get_gym_plan_usage(db, gym)


@router.patch("/{gym_id}/online-payments", response_model=GymOut)
def set_online_payments(gym_id: uuid.UUID, body: OnlinePaymentsUpdate, db: DbSession, user: CurrentUser) -> Gym:
    """El administrador del gimnasio decide si los socios pueden pagar online (Stripe)."""
    if not is_superadmin(user) and not has_permission(user, Permission.GYMS_UPDATE_OWN):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Sin permiso para cambiar la configuración de pagos")
    gym = _get_visible_gym(db, user, gym_id)
    gym.online_payments_enabled = body.enabled
    audit.record(db, action="gym.online_payments", entity_type="gym", entity_id=gym.id,
                 actor_user_id=user.id, gym_id=gym.id, details={"enabled": body.enabled})
    db.commit()
    db.refresh(gym)
    return gym


@router.patch("/{gym_id}/plan-tier", response_model=GymOut)
def update_plan_tier(gym_id: uuid.UUID, body: PlanTierUpdate, db: DbSession, user: CurrentUser) -> Gym:
    if not is_superadmin(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solo SUPERADMIN puede modificar el plan comercial")
    gym = _get_visible_gym(db, user, gym_id)
    old_tier = gym.plan_tier
    gym.plan_tier = body.plan_tier
    if body.plan_expires_at is not None:
        gym.plan_expires_at = body.plan_expires_at
    if body.plan_status is not None:
        gym.plan_status = body.plan_status
    if not gym.plan_started_at:
        gym.plan_started_at = datetime.now(UTC)

    # Registro en historial de cambios
    history = GymPlanHistory(
        gym_id=gym.id,
        from_tier=old_tier,
        to_tier=body.plan_tier,
        changed_by_user_id=user.id,
        reason="admin_grant",
        notes=body.notes or "Modificación administrativa manual de SUPERADMIN",
    )
    db.add(history)

    audit.record(
        db,
        action="gym.update_plan_tier",
        entity_type="gym",
        entity_id=gym.id,
        actor_user_id=user.id,
        gym_id=gym.id,
        details={
            "old_plan_tier": old_tier,
            "new_plan_tier": body.plan_tier,
            "plan_status": gym.plan_status,
            "plan_expires_at": gym.plan_expires_at.isoformat() if gym.plan_expires_at else None,
            "notes": body.notes,
        },
    )
    db.commit()
    return gym


@router.get("/{gym_id}/subscription", response_model=GymSubscriptionDetailOut)
def get_gym_subscription(gym_id: uuid.UUID, db: DbSession, user: CurrentUser) -> GymSubscriptionDetailOut:
    gym = _get_visible_gym(db, user, gym_id)
    plan_def = get_plan_definition(gym.plan_tier)
    usage = get_gym_plan_usage(db, gym)

    invoices = list(
        db.scalars(
            select(GymSaaSInvoice)
            .where(GymSaaSInvoice.gym_id == gym.id)
            .order_by(GymSaaSInvoice.created_at.desc())
            .limit(50)
        )
    )

    history = list(
        db.scalars(
            select(GymPlanHistory)
            .where(GymPlanHistory.gym_id == gym.id)
            .order_by(GymPlanHistory.created_at.desc())
            .limit(50)
        )
    )

    available_plans = {
        k: {
            "name": v.name,
            "price_cents": v.price_cents,
            "currency": v.currency,
            "billing_period": v.billing_period,
            "max_members": v.max_members,
            "max_trainers": v.max_trainers,
            "features": v.features,
            "description": v.description,
        }
        for k, v in COMMERCIAL_PLANS.items()
        if k in GYM_PLAN_TIERS
    }

    return GymSubscriptionDetailOut(
        gym_id=gym.id,
        gym_name=gym.name,
        plan_tier=gym.plan_tier,
        plan_name=plan_def.name,
        plan_status=gym.plan_status,
        price_cents=gym.plan_price_cents or plan_def.price_cents,
        currency=gym.currency,
        billing_period=plan_def.billing_period,
        plan_started_at=gym.plan_started_at,
        plan_expires_at=gym.plan_expires_at,
        plan_cancel_at_period_end=gym.plan_cancel_at_period_end,
        plan_pending_downgrade=gym.plan_pending_downgrade,
        active_members=usage["active_members"],
        max_members=usage["max_members"],
        members_quota_reached=usage["members_quota_reached"],
        active_trainers=usage["active_trainers"],
        max_trainers=usage["max_trainers"],
        trainers_quota_reached=usage["trainers_quota_reached"],
        features=plan_def.features,
        description=plan_def.description,
        invoices=invoices,
        history=history,
        available_plans=available_plans,
    )


@router.post("/{gym_id}/subscription/checkout", response_model=SaaSCheckoutOut, status_code=201)
def start_saas_checkout(
    gym_id: uuid.UUID,
    body: SaaSCheckoutIn,
    db: DbSession,
    user: CurrentUser,
    provider: CheckoutProvider = Depends(get_provider),
) -> SaaSCheckoutOut:
    gym = _get_visible_gym(db, user, gym_id)
    if not is_superadmin(user) and not has_permission(user, Permission.GYMS_UPDATE_OWN):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Permiso insuficiente para contratar planes")

    if gym.plan_tier == body.target_tier and gym.plan_status == "active":
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            f"El gimnasio ya tiene contratado el plan {body.target_tier.upper()}",
        )

    target_def = get_plan_definition(body.target_tier)
    if target_def.price_cents <= 0:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "El plan gratuito no requiere pago online")

    cid = uuid.uuid4()
    base = get_settings().app_base_url.rstrip("/")
    session = provider.create_session(
        amount_cents=target_def.price_cents,
        currency=target_def.currency,
        description=f"Suscripción TranIA {target_def.name} · {gym.name}",
        success_url=f"{base}/subscription?checkout_success={cid}",
        cancel_url=f"{base}/subscription?checkout_cancelled={cid}",
        reference=f"saas_{cid}",
        customer_email=user.email,
    )

    now = datetime.now(UTC)
    invoice_number = f"TR-{now.year}-{uuid.uuid4().hex[:6].upper()}"
    invoice = GymSaaSInvoice(
        id=cid,
        gym_id=gym.id,
        number=invoice_number,
        plan_tier=body.target_tier,
        amount_cents=target_def.price_cents,
        currency=target_def.currency,
        status="pending",
        payment_method="card" if provider.name == "stripe" else "simulated",
        reference=session.id,
        period_start=now,
        period_end=now + timedelta(days=30),
    )
    db.add(invoice)

    audit.record(
        db,
        action="gym.subscription_checkout_start",
        entity_type="gym",
        entity_id=gym.id,
        actor_user_id=user.id,
        gym_id=gym.id,
        details={"target_tier": body.target_tier, "amount_cents": target_def.price_cents, "provider": provider.name},
    )
    db.commit()

    return SaaSCheckoutOut(
        id=cid,
        checkout_url=session.url,
        target_tier=body.target_tier,
        amount_cents=target_def.price_cents,
        currency=target_def.currency,
        simulated=provider.name == "dev",
        status="pending",
    )


@router.post("/{gym_id}/subscription/checkout/{checkout_id}/simulate", response_model=GymSubscriptionDetailOut)
def simulate_saas_checkout(
    gym_id: uuid.UUID,
    checkout_id: uuid.UUID,
    db: DbSession,
    user: CurrentUser,
    approve: bool = True,
) -> GymSubscriptionDetailOut:
    settings = get_settings()
    if settings.payment_provider != "dev" or settings.env == "production":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "La simulación solo existe con el proveedor de desarrollo")

    gym = _get_visible_gym(db, user, gym_id)
    if not is_superadmin(user) and not has_permission(user, Permission.GYMS_UPDATE_OWN):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Permiso insuficiente")

    invoice = db.get(GymSaaSInvoice, checkout_id)
    if invoice is None or invoice.gym_id != gym.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Intento de pago SaaS no encontrado")

    if invoice.status == "pending":
        if approve:
            old_tier = gym.plan_tier
            target_tier = invoice.plan_tier
            now = datetime.now(UTC)
            gym.plan_tier = target_tier
            gym.plan_status = "active"
            gym.plan_started_at = now
            gym.plan_expires_at = now + timedelta(days=30)
            gym.plan_price_cents = invoice.amount_cents
            gym.plan_cancel_at_period_end = False
            gym.plan_pending_downgrade = None

            invoice.status = "paid"
            invoice.paid_at = now
            invoice.reference = f"sim_{invoice.reference}"

            history = GymPlanHistory(
                gym_id=gym.id,
                from_tier=old_tier,
                to_tier=target_tier,
                changed_by_user_id=user.id,
                reason="checkout_payment",
                notes=f"Pago confirmado mediante simulador ({invoice.number})",
            )
            db.add(history)
            audit.record(
                db,
                action="gym.subscription_activated",
                entity_type="gym",
                entity_id=gym.id,
                actor_user_id=user.id,
                gym_id=gym.id,
                details={"from_tier": old_tier, "to_tier": target_tier, "invoice_number": invoice.number},
            )
        else:
            invoice.status = "failed"
            audit.record(
                db,
                action="gym.subscription_failed",
                entity_type="gym",
                entity_id=gym.id,
                actor_user_id=user.id,
                gym_id=gym.id,
                details={"target_tier": invoice.plan_tier, "invoice_number": invoice.number},
            )
        db.commit()

    return get_gym_subscription(gym_id, db, user)


@router.post("/{gym_id}/subscription/downgrade", response_model=GymOut)
def request_plan_downgrade(
    gym_id: uuid.UUID,
    body: SaaSDowngradeIn,
    db: DbSession,
    user: CurrentUser,
) -> Gym:
    gym = _get_visible_gym(db, user, gym_id)
    if not is_superadmin(user) and not has_permission(user, Permission.GYMS_UPDATE_OWN):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Permiso insuficiente")

    tier_order = {"free": 0, "solo": 1, "pro": 2, "elite": 3}
    if tier_order.get(body.target_tier, 0) >= tier_order.get(gym.plan_tier, 0):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY, "El plan de reducción debe ser inferior al plan actual"
        )

    gym.plan_cancel_at_period_end = True
    gym.plan_pending_downgrade = body.target_tier

    history = GymPlanHistory(
        gym_id=gym.id,
        from_tier=gym.plan_tier,
        to_tier=body.target_tier,
        changed_by_user_id=user.id,
        reason="downgrade_scheduled",
        notes=f"Reducción programada al finalizar el ciclo ({gym.plan_expires_at.isoformat() if gym.plan_expires_at else 'inmediato'})",
    )
    db.add(history)

    audit.record(
        db,
        action="gym.subscription_downgrade_scheduled",
        entity_type="gym",
        entity_id=gym.id,
        actor_user_id=user.id,
        gym_id=gym.id,
        details={"current_tier": gym.plan_tier, "target_tier": body.target_tier},
    )
    db.commit()
    return gym


@router.delete("/{gym_id}", status_code=status.HTTP_204_NO_CONTENT)
def deactivate_gym(
    gym_id: uuid.UUID, db: DbSession, user: User = Depends(require(Permission.GYMS_DEACTIVATE))
) -> Response:
    gym = _get_visible_gym(db, user, gym_id)
    gym.is_active = False
    gym.deactivated_at = datetime.now(UTC)
    audit.record(db, action="gym.deactivate", entity_type="gym", entity_id=gym.id,
                 actor_user_id=user.id, gym_id=gym.id)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
