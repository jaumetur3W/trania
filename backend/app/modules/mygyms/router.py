"""Varios gimnasios con una sola cuenta: «entre semana en Valencia y el fin de semana en el pueblo».

Una persona (un `User`) puede ser socia de varios gimnasios a la vez, con una ficha de socio y una membresía propias
en cada uno (cada gimnasio le cobra su cuota). `users.gym_id` es el gimnasio ACTIVO: todo el backend ya trabaja con él
(rutinas, reservas, QR, marca…), así que cambiar de gimnasio es solo moverlo. Nadie puede activar un gimnasio donde
no tenga una ficha de socio activa.
"""
import uuid
from datetime import date

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlalchemy import select

from app.core import audit
from app.core.deps import CurrentUser, DbSession, role_of
from app.core.permissions import Role
from app.models import Gym, GymBranding, Member, Membership, MembershipPlan
from app.modules.memberships.logic import ENTRY_CATEGORIES
from app.modules.users.schemas import UserOut, user_out

router = APIRouter(tags=["me"])


class MyGymOut(BaseModel):
    id: uuid.UUID
    name: str
    city: str | None
    is_current: bool
    plan_name: str | None = None          # tarifa vigente (acceso o clases) en ese gimnasio
    valid_until: date | None = None
    price_cents: int | None = None
    currency: str | None = None
    primary_color: str | None = None      # color de su marca, para distinguirlos en el selector


def _member_role(user: CurrentUser) -> None:
    if role_of(user) is not Role.MEMBER:
        raise HTTPException(403, "Solo las cuentas de socio pueden tener varios gimnasios")


def _my_gym_members(db, user) -> list[tuple[Member, Gym]]:
    rows = db.execute(
        select(Member, Gym).join(Gym, Gym.id == Member.gym_id)
        .where(Member.user_id == user.id, Member.deleted_at.is_(None), Member.status == "active",
               Gym.is_active.is_(True), Gym.kind == "gym").order_by(Gym.name)).all()
    return [(m, g) for m, g in rows]


@router.get("/me/gyms", response_model=list[MyGymOut])
def my_gyms(db: DbSession, user: CurrentUser) -> list[MyGymOut]:
    """Los gimnasios de los que soy socio activo, con la cuota vigente en cada uno."""
    _member_role(user)
    today, out = date.today(), []
    for member, gym in _my_gym_members(db, user):
        row = db.execute(
            select(Membership, MembershipPlan.name).join(MembershipPlan, MembershipPlan.id == Membership.plan_id)
            .where(Membership.member_id == member.id, Membership.status == "active", Membership.category.in_(ENTRY_CATEGORIES),
                   Membership.start_date <= today, Membership.end_date >= today)
            .order_by(Membership.end_date.desc()).limit(1)).first()
        color = db.scalar(select(GymBranding.primary_color).where(GymBranding.gym_id == gym.id, GymBranding.is_active.is_(True)))
        out.append(MyGymOut(
            id=gym.id, name=gym.name, city=gym.city, is_current=gym.id == user.gym_id,
            plan_name=row[1] if row else None, valid_until=row[0].end_date if row else None,
            price_cents=row[0].price_cents if row else None, currency=row[0].currency if row else None,
            primary_color=color))
    return out


@router.post("/me/gyms/{gym_id}/switch", response_model=UserOut)
def switch_gym(gym_id: uuid.UUID, db: DbSession, user: CurrentUser) -> UserOut:
    """Cambia el gimnasio activo. Solo a uno donde ya soy socio activo."""
    _member_role(user)
    target = next(((m, g) for m, g in _my_gym_members(db, user) if g.id == gym_id), None)
    if target is None:
        raise HTTPException(404, "No eres socio activo de ese gimnasio")
    if user.gym_id != gym_id:
        previous = user.gym_id
        user.gym_id = gym_id
        audit.record(db, action="member.switch_gym", entity_type="gym", entity_id=gym_id, actor_user_id=user.id, gym_id=gym_id,
                     details={"from_gym_id": str(previous) if previous else None})
        db.commit()
        db.refresh(user)
    return user_out(user, member_id=target[0].id, is_member=True)
