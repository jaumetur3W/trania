"""Espacio personal: permite entrenar con TranIA sin pertenecer a ningún gimnasio.

Modelo: la persona obtiene su propio tenant (`Gym.kind = 'personal'`, plan 'personal') en el que es el ÚNICO socio.
Así todo el entrenamiento (rutinas, series, marcas, volumen, importación…) funciona igual que en un gimnasio y el
aislamiento por `gym_id` sigue intacto: nadie más puede ver ese tenant, que además no aparece en catálogos ni listados.
"""
import secrets
import uuid
from datetime import UTC, datetime

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import audit
from app.core.deps import role_of
from app.core.permissions import Role
from app.models import CheckoutSession, Gym, Member, Payment, User


def new_access_code() -> str:
    return secrets.token_urlsafe(24)


def provision_personal_space(db: Session, user: User) -> Member:
    """Crea (idempotente) el espacio personal del usuario y su ficha de socio activa. No hace commit."""
    if role_of(user) is not Role.MEMBER:
        raise HTTPException(403, "Solo las cuentas de socio pueden crear un espacio personal")
    if user.gym_id is not None:
        member = db.scalar(select(Member).where(Member.user_id == user.id, Member.gym_id == user.gym_id,
                                                Member.deleted_at.is_(None)))
        if user.gym is not None and user.gym.kind == "personal" and member is not None:
            return member
        raise HTTPException(409, "Ya perteneces a un gimnasio")

    # Un intento anterior de unirse a un gimnasio (socio «inactive» sin historial) se descarta
    for old in db.scalars(select(Member).where(Member.user_id == user.id, Member.deleted_at.is_(None))):
        if old.status == "active":
            raise HTTPException(409, "Ya eres socio de un gimnasio")
        for co in db.scalars(select(CheckoutSession).where(CheckoutSession.member_id == old.id, CheckoutSession.status == "open")):
            co.status = "expired"
            db.get(Payment, co.payment_id).status = "failed"
        old.deleted_at = datetime.now(UTC)
        old.user_id = None
    db.flush()

    token = uuid.uuid4().hex[:12]
    gym = Gym(kind="personal", name=f"Espacio personal {token}", slug=f"personal-{token}", plan_tier="personal",
              plan_status="active", plan_price_cents=0)
    db.add(gym)
    db.flush()
    member = Member(gym_id=gym.id, user_id=user.id, first_name=user.first_name, last_name=user.last_name, email=user.email,
                    phone=user.phone, status="active", access_code=new_access_code())
    db.add(member)
    user.gym_id = gym.id
    db.flush()
    db.refresh(user)
    audit.record(db, action="personal_space.create", entity_type="gym", entity_id=gym.id, actor_user_id=user.id, gym_id=gym.id)
    return member
