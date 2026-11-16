import uuid
from datetime import UTC, date, datetime, timedelta

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.core.deps import DbSession, require
from app.core.permissions import Permission
from app.core.tenancy import GymId
from app.models import AuditLog, Booking, Equipment, Member, Membership, Payment, Schedule, User
from app.modules.access.router import occupancy

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


class Activity(BaseModel):
    action: str
    entity_type: str
    created_at: datetime


class Summary(BaseModel):
    members_total: int
    members_active: int
    new_members_30d: int
    left_members_30d: int
    active_memberships: int
    expiring_memberships_7d: int
    revenue_month_cents: int
    pending_payments_cents: int
    occupancy_now: int
    upcoming_sessions_7d: int
    bookings_upcoming: int
    equipment_out_of_order: int
    churn_base_30d: int
    churned_members_30d: int
    churn_rate_30d: float
    recent_activity: list[Activity]


def _churn_30d(db: Session, gym_id: uuid.UUID, today: date) -> tuple[int, int, float]:
    """Abandono a 30 días: socios con cuota de acceso vigente hace 30 días que hoy no tienen ninguna.
    Base = socios con membresía de acceso que cubría la fecha de hace 30 días (y no canceladas antes)."""
    d30 = today - timedelta(days=30)
    cancelled_after = datetime(d30.year, d30.month, d30.day, tzinfo=UTC)
    base_ids = set(db.scalars(select(Membership.member_id).where(
        Membership.gym_id == gym_id, Membership.category == "access",
        Membership.start_date <= d30, Membership.end_date >= d30,
        or_(Membership.status == "active",
            and_(Membership.status == "cancelled", Membership.cancelled_at >= cancelled_after)),
    ).distinct()).all())
    retained_ids = set(db.scalars(select(Membership.member_id).where(
        Membership.gym_id == gym_id, Membership.category == "access", Membership.status == "active",
        Membership.start_date <= today, Membership.end_date >= today).distinct()).all())
    churned = len(base_ids - retained_ids)
    rate = round(churned / len(base_ids) * 100, 1) if base_ids else 0.0
    return len(base_ids), churned, rate


@router.get("/summary", response_model=Summary)
def summary(db: DbSession, gym_id: GymId,
            actor: User = Depends(require(Permission.DASHBOARD_READ))) -> Summary:
    today = date.today()
    now = datetime.now(UTC)
    d30 = today - timedelta(days=30)

    def one(stmt) -> int:
        return int(db.scalar(stmt) or 0)

    live = (Member.gym_id == gym_id, Member.deleted_at.is_(None))
    valid_ms = (Membership.gym_id == gym_id, Membership.status == "active",
                Membership.start_date <= today, Membership.end_date >= today)
    month_start = datetime(today.year, today.month, 1, tzinfo=UTC)
    churn_base, churned, churn_rate = _churn_30d(db, gym_id, today)
    activity = db.execute(select(AuditLog.action, AuditLog.entity_type, AuditLog.created_at)
                          .where(AuditLog.gym_id == gym_id).order_by(AuditLog.created_at.desc()).limit(10)).all()
    return Summary(
        members_total=one(select(func.count(Member.id)).where(Member.gym_id == gym_id)),
        members_active=one(select(func.count(Member.id)).where(*live, Member.status == "active")),
        new_members_30d=one(select(func.count(Member.id)).where(Member.gym_id == gym_id, Member.joined_at >= d30)),
        left_members_30d=one(select(func.count(Member.id)).where(Member.gym_id == gym_id, Member.left_at >= d30)),
        active_memberships=one(select(func.count(func.distinct(Membership.member_id))).where(*valid_ms)),
        expiring_memberships_7d=one(select(func.count(Membership.id)).where(
            *valid_ms, Membership.end_date <= today + timedelta(days=7))),
        revenue_month_cents=one(select(func.coalesce(func.sum(Payment.amount_cents - Payment.refunded_cents), 0)).where(
            Payment.gym_id == gym_id, Payment.status == "paid", Payment.paid_at >= month_start)),
        pending_payments_cents=one(select(func.coalesce(func.sum(Payment.amount_cents), 0)).where(
            Payment.gym_id == gym_id, Payment.status == "pending")),
        occupancy_now=occupancy(db, gym_id),
        upcoming_sessions_7d=one(select(func.count(Schedule.id)).where(
            Schedule.gym_id == gym_id, Schedule.status == "scheduled", Schedule.starts_at >= now,
            Schedule.starts_at < now + timedelta(days=7))),
        bookings_upcoming=one(select(func.count(Booking.id)).join(Schedule, Schedule.id == Booking.schedule_id).where(
            Booking.gym_id == gym_id, Booking.status == "booked", Schedule.starts_at >= now)),
        equipment_out_of_order=one(select(func.count(Equipment.id)).where(
            Equipment.gym_id == gym_id, Equipment.is_active.is_(True), Equipment.status != "available")),
        churn_base_30d=churn_base,
        churned_members_30d=churned,
        churn_rate_30d=churn_rate,
        recent_activity=[Activity(action=a, entity_type=e, created_at=c) for a, e, c in activity],
    )


class MonthPoint(BaseModel):
    month: str  # YYYY-MM
    revenue_cents: int
    new_members: int


@router.get("/trends", response_model=list[MonthPoint])
def trends(db: DbSession, gym_id: GymId, months: int = 6,
           actor: User = Depends(require(Permission.DASHBOARD_READ))) -> list[MonthPoint]:
    """Serie mensual (ingresos netos y altas) de los últimos `months` meses, incluido el actual."""
    months = max(1, min(months, 24))
    today = date.today()
    y, m = today.year, today.month
    keys: list[tuple[int, int]] = []
    for _ in range(months):
        keys.append((y, m))
        y, m = (y, m - 1) if m > 1 else (y - 1, 12)
    keys.reverse()
    start = datetime(keys[0][0], keys[0][1], 1, tzinfo=UTC)
    py, pm = func.extract("year", Payment.paid_at), func.extract("month", Payment.paid_at)
    my, mm = func.extract("year", Member.joined_at), func.extract("month", Member.joined_at)
    pay_rows = db.execute(
        select(py, pm, func.sum(Payment.amount_cents - Payment.refunded_cents))
        .where(Payment.gym_id == gym_id, Payment.status == "paid", Payment.paid_at >= start)
        .group_by(py, pm)).all()
    mem_rows = db.execute(
        select(my, mm, func.count(Member.id))
        .where(Member.gym_id == gym_id, Member.joined_at >= start.date()).group_by(my, mm)).all()
    rev = {(int(a), int(b)): int(c) for a, b, c in pay_rows}
    new = {(int(a), int(b)): int(c) for a, b, c in mem_rows}
    return [MonthPoint(month=f"{k[0]}-{k[1]:02d}", revenue_cents=rev.get(k, 0), new_members=new.get(k, 0))
            for k in keys]
