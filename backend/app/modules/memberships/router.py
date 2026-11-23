import uuid
from datetime import UTC, date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select

from app.core import audit
from app.core.deps import CurrentUser, DbSession, require
from app.core.permissions import Permission
from app.core.tenancy import GymId, get_in_gym, get_scoped, member_of
from app.models import Member, Membership, MembershipPlan, User
from app.modules.checkout.providers import CheckoutProvider, get_provider
from app.modules.checkout.router import subscription_for_membership
from app.modules.memberships.logic import effective_status, end_date_for, has_overlap
from app.modules.memberships.schemas import MembershipCreate, MembershipOut

router = APIRouter(tags=["memberships"])


def _sync_subscription(db, m: Membership, provider: CheckoutProvider, action: str) -> None:
    """Refleja la baja/reanudación en la suscripción recurrente de Stripe (si la hay) ANTES de confirmar en BD:
    si Stripe falla, no cambiamos nada y el socio no se queda cobrando sin saberlo."""
    sub = subscription_for_membership(db, m)
    if sub is None:
        return
    try:
        if action == "cancel_now":
            provider.cancel_subscription(sub.provider_subscription_id)
        else:
            provider.set_cancel_at_period_end(sub.provider_subscription_id, action == "cancel_at_end")
    except RuntimeError:
        raise HTTPException(502, "No se pudo actualizar la suscripción en el proveedor de pago; inténtalo de nuevo") from None


def to_out(m: Membership) -> MembershipOut:
    return MembershipOut(
        id=m.id, gym_id=m.gym_id, member_id=m.member_id, plan_id=m.plan_id,
        renewed_from_id=m.renewed_from_id, category=m.category, start_date=m.start_date, end_date=m.end_date,
        price_cents=m.price_cents, currency=m.currency, cancel_at_period_end=m.cancel_at_period_end,
        status=effective_status(m, date.today()), cancelled_at=m.cancelled_at,
    )


def _create(db, gym_id, member: Member, plan: MembershipPlan, start: date,
            renewed_from=None) -> Membership:
    if member.status != "active":
        raise HTTPException(409, "El socio está de baja")
    if not plan.is_active:
        raise HTTPException(409, "El plan está desactivado")
    end = end_date_for(start, plan.duration_days)
    if has_overlap(db, member.id, plan.category, start, end):
        raise HTTPException(409, "El socio ya tiene una membresía en ese periodo; usa la renovación")
    m = Membership(gym_id=gym_id, member_id=member.id, plan_id=plan.id, category=plan.category, start_date=start,
                   end_date=end, price_cents=plan.price_cents, currency=plan.currency,
                   renewed_from_id=renewed_from)
    db.add(m)
    db.flush()
    return m


@router.post("/memberships", response_model=MembershipOut, status_code=201)
def create_membership(body: MembershipCreate, db: DbSession, gym_id: GymId,
                      actor: User = Depends(require(Permission.MEMBERSHIPS_MANAGE))) -> MembershipOut:
    member = get_in_gym(db, Member, body.member_id, gym_id, "Socio")
    plan = get_in_gym(db, MembershipPlan, body.plan_id, gym_id, "Plan")
    m = _create(db, gym_id, member, plan, body.start_date or date.today())
    audit.record(db, action="membership.create", entity_type="membership", entity_id=m.id,
                 actor_user_id=actor.id, gym_id=gym_id, details={"member_id": str(member.id)})
    db.commit()
    return to_out(m)


@router.get("/memberships", response_model=list[MembershipOut])
def list_memberships(db: DbSession, gym_id: GymId, member_id: uuid.UUID | None = None,
                     limit: int = 100, offset: int = 0,
                     actor: User = Depends(require(Permission.MEMBERSHIPS_READ))) -> list[MembershipOut]:
    q = select(Membership).where(Membership.gym_id == gym_id)
    if member_id:
        q = q.where(Membership.member_id == member_id)
    q = q.order_by(Membership.start_date.desc()).limit(max(1, min(limit, 200))).offset(max(0, offset))
    return [to_out(m) for m in db.scalars(q)]


@router.get("/memberships/{membership_id}", response_model=MembershipOut)
def get_membership(membership_id: uuid.UUID, db: DbSession,
                   actor: User = Depends(require(Permission.MEMBERSHIPS_READ))) -> MembershipOut:
    return to_out(get_scoped(db, Membership, membership_id, actor, "Membresía"))


@router.post("/memberships/{membership_id}/renew", response_model=MembershipOut, status_code=201)
def renew_membership(membership_id: uuid.UUID, db: DbSession, plan_id: uuid.UUID | None = None,
                     actor: User = Depends(require(Permission.MEMBERSHIPS_MANAGE))) -> MembershipOut:
    """Nueva membresía que empieza el día siguiente al fin de la actual (o hoy si ya caducó).
    Usa el mismo plan salvo que se indique otro."""
    old = get_scoped(db, Membership, membership_id, actor, "Membresía")
    if old.status == "cancelled":
        raise HTTPException(409, "No se puede renovar una membresía cancelada")
    member = db.get(Member, old.member_id)
    plan = get_in_gym(db, MembershipPlan, plan_id or old.plan_id, old.gym_id, "Plan")
    start = max(date.today(), old.end_date + timedelta(days=1))
    m = _create(db, old.gym_id, member, plan, start, renewed_from=old.id)
    audit.record(db, action="membership.renew", entity_type="membership", entity_id=m.id,
                 actor_user_id=actor.id, gym_id=old.gym_id, details={"from": str(old.id)})
    db.commit()
    return to_out(m)


@router.post("/memberships/{membership_id}/cancel", response_model=MembershipOut)
def cancel_membership(membership_id: uuid.UUID, db: DbSession,
                      actor: User = Depends(require(Permission.MEMBERSHIPS_MANAGE)),
                      provider: CheckoutProvider = Depends(get_provider)) -> MembershipOut:
    m = get_scoped(db, Membership, membership_id, actor, "Membresía")
    if m.status == "cancelled":
        raise HTTPException(409, "La membresía ya está cancelada")
    _sync_subscription(db, m, provider, "cancel_now")
    m.status, m.cancelled_at, m.cancel_at_period_end = "cancelled", datetime.now(UTC), False
    audit.record(db, action="membership.cancel", entity_type="membership", entity_id=m.id,
                 actor_user_id=actor.id, gym_id=m.gym_id)
    db.commit()
    return to_out(m)


@router.post("/me/memberships/{membership_id}/cancel", response_model=MembershipOut, tags=["me"])
def cancel_my_membership(membership_id: uuid.UUID, db: DbSession, user: CurrentUser,
                         provider: CheckoutProvider = Depends(get_provider)) -> MembershipOut:
    member = member_of(db, user)
    m = db.get(Membership, membership_id)
    if member is None or m is None or m.member_id != member.id:
        raise HTTPException(404, "Membresía no encontrada")
    if m.status == "cancelled" or effective_status(m, date.today()) == "expired":
        raise HTTPException(409, "La membresía ya no está vigente")
    if m.cancel_at_period_end:
        raise HTTPException(409, "La baja ya está programada")
    _sync_subscription(db, m, provider, "cancel_at_end")
    m.cancel_at_period_end = True
    m.cancelled_at = datetime.now(UTC)
    audit.record(db, action="membership.self_cancel_scheduled", entity_type="membership", entity_id=m.id,
                 actor_user_id=user.id, gym_id=m.gym_id)
    db.commit()
    return to_out(m)


@router.post("/me/memberships/{membership_id}/resume", response_model=MembershipOut, tags=["me"])
def resume_my_membership(membership_id: uuid.UUID, db: DbSession, user: CurrentUser,
                         provider: CheckoutProvider = Depends(get_provider)) -> MembershipOut:
    member = member_of(db, user)
    m = db.get(Membership, membership_id)
    if member is None or m is None or m.member_id != member.id:
        raise HTTPException(404, "Membresía no encontrada")
    if not m.cancel_at_period_end or m.status == "cancelled" or effective_status(m, date.today()) == "expired":
        raise HTTPException(409, "La membresía no tiene una baja pendiente que se pueda deshacer")
    _sync_subscription(db, m, provider, "resume")
    m.cancel_at_period_end = False
    m.cancelled_at = None
    audit.record(db, action="membership.self_cancel_reverted", entity_type="membership", entity_id=m.id,
                 actor_user_id=user.id, gym_id=m.gym_id)
    db.commit()
    return to_out(m)


@router.get("/me/memberships", response_model=list[MembershipOut], tags=["me"])
def my_memberships(db: DbSession, user: CurrentUser) -> list[MembershipOut]:
    member = member_of(db, user)
    if member is None:
        return []
    rows = db.scalars(select(Membership).where(Membership.member_id == member.id)
                      .order_by(Membership.start_date.desc()))
    return [to_out(m) for m in rows]
