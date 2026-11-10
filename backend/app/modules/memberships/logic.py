from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Membership


def effective_status(m: Membership, today: date) -> str:
    """cancelled | expired | upcoming | active (la caducidad se deriva de las fechas)."""
    if m.status == "cancelled":
        return "cancelled"
    if m.end_date < today:
        return "expired"
    if m.cancel_at_period_end:
        return "cancelling"
    if m.start_date > today:
        return "upcoming"
    return "active"


def end_date_for(start: date, duration_days: int) -> date:
    return start + timedelta(days=duration_days - 1)  # inclusive


def has_overlap(db: Session, member_id, category: str, start: date, end: date) -> bool:
    """Solo se solapan membresías de la MISMA categoría: un socio puede tener a la vez acceso,
    un bono de clases y extras."""
    return db.scalar(
        select(Membership.id).where(
            Membership.member_id == member_id, Membership.status == "active", Membership.category == category,
            Membership.start_date <= end, Membership.end_date >= start,
        ).limit(1)
    ) is not None


def latest_end(db: Session, member_id, category: str) -> date | None:
    return db.scalar(select(func.max(Membership.end_date)).where(
        Membership.member_id == member_id, Membership.status == "active", Membership.category == category))


ENTRY_CATEGORIES = ("access", "classes")  # los extras (addon) no dan derecho de entrada ni de reserva


def member_has_valid_membership(db: Session, member_id, today: date) -> bool:
    return db.scalar(
        select(Membership.id).where(
            Membership.member_id == member_id, Membership.status == "active",
            Membership.category.in_(ENTRY_CATEGORIES),
            Membership.start_date <= today, Membership.end_date >= today,
        ).limit(1)
    ) is not None
