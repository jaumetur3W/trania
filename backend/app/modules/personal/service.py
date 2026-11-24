"""Espacio personal: permite entrenar con TranIA sin pertenecer a ningún gimnasio.

Modelo: la persona obtiene su propio tenant (`Gym.kind = 'personal'`, plan 'personal') en el que es el ÚNICO socio.
Así todo el entrenamiento (rutinas, series, marcas, volumen, importación…) funciona igual que en un gimnasio y el
aislamiento por `gym_id` sigue intacto: nadie más puede ver ese tenant, que además no aparece en catálogos ni listados.
"""
import secrets
import uuid
from datetime import UTC, datetime

from fastapi import HTTPException
from sqlalchemy import select, text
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


# Tablas con (gym_id, member_id) del socio: se reasignan al nuevo gimnasio y a su nueva ficha.
_MEMBER_TABLES = ("sport_profiles", "workout_plans", "workout_logs", "personal_records", "recommendations", "body_measurements",
                  "recovery_checkins", "health_samples", "health_sync_consents", "nutrition_targets")
# Hijas que solo tienen gym_id (cuelgan de las anteriores): todo lo que hay en el espacio personal es de esa persona.
_GYM_ONLY_TABLES = ("workout_sessions", "workout_exercises", "exercise_logs", "sets")
_MEMBER_PROFILE_FIELDS = ("sex", "birth_date", "photo_path", "phone")


def migrate_personal_space(db: Session, user: User, new_member: Member) -> dict[str, int]:
    """Lleva el historial de la persona de su espacio personal al gimnasio al que se une. No hace commit.

    Reasigna (no copia) las filas, así que nada se duplica ni se pierde; luego cierra el espacio personal. Es
    deliberadamente tonta: solo cambia `gym_id` / `member_id`, sin recalcular nada. Devuelve cuántas filas movió por tabla."""
    old_gym = user.gym
    if old_gym is None or old_gym.kind != "personal":
        return {}
    old_member = db.scalar(select(Member).where(Member.user_id == user.id, Member.gym_id == old_gym.id, Member.deleted_at.is_(None)))
    if old_member is None:
        return {}
    moved: dict[str, int] = {}
    p = {"og": old_gym.id, "ng": new_member.gym_id, "om": old_member.id, "nm": new_member.id}
    for t in _MEMBER_TABLES:  # nombres fijos de este módulo (no entrada de usuario)
        moved[t] = db.execute(text(f"UPDATE {t} SET gym_id = :ng, member_id = :nm WHERE member_id = :om AND gym_id = :og"), p).rowcount
    for t in _GYM_ONLY_TABLES:
        moved[t] = db.execute(text(f"UPDATE {t} SET gym_id = :ng WHERE gym_id = :og"), p).rowcount
    # Ejercicios propios del espacio personal (hoy no se pueden crear, pero si los hubiera, no se pierden ni chocan por slug)
    moved["exercises"] = db.execute(text("UPDATE exercises SET gym_id = :ng, slug = slug || '-' || left(id::text, 6) WHERE gym_id = :og"), p).rowcount
    for f in _MEMBER_PROFILE_FIELDS:  # datos de la ficha que el alta en el gimnasio no pedía
        if getattr(new_member, f) in (None, ""):
            setattr(new_member, f, getattr(old_member, f))
    old_member.deleted_at, old_member.user_id, old_member.status = datetime.now(UTC), None, "inactive"
    old_gym.is_active = False
    db.flush()
    audit.record(db, action="personal_space.migrated", entity_type="member", entity_id=new_member.id, actor_user_id=user.id,
                 gym_id=new_member.gym_id, details={"rows": sum(moved.values()), "from_gym": str(old_gym.id)})
    return moved
