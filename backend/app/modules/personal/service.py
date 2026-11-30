"""Espacio personal: permite entrenar con TranIA sin pertenecer a ningún gimnasio.

Modelo: la persona obtiene su propio tenant (`Gym.kind = 'personal'`, plan 'personal') en el que es el ÚNICO socio.
Así todo el entrenamiento (rutinas, series, marcas, volumen, importación…) funciona igual que en un gimnasio y el
aislamiento por `gym_id` sigue intacto: nadie más puede ver ese tenant, que además no aparece en catálogos ni listados.
"""
import secrets
import uuid
from datetime import UTC, date, datetime

from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core import audit
from app.core.db import Base
from app.core.deps import role_of
from app.core.permissions import Role
from app.models import CheckoutSession, Exercise, Gym, Member, Payment, User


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


# --------------------------------------------------------- de espacio personal a gimnasio
# Tablas con `gym_id` cuyos datos son de la propia persona y viajan con ella al gimnasio (conservan su historial).
MOVED_TABLES = frozenset({
    "members", "sport_profiles", "workout_plans", "workout_sessions", "workout_exercises", "workout_logs",
    "exercise_logs", "sets", "personal_records", "recommendations", "body_measurements", "recovery_checkins",
    "health_samples", "health_sync_consents", "nutrition_targets",
})
# El resto de tablas con `gym_id` no se traspasan: son del tenant (catálogo propio, marca, facturación, auditoría…)
# o no se usan en un espacio personal (clases, reservas, pagos, accesos…). Un test obliga a clasificar cada tabla nueva.
KEPT_TABLES = frozenset({
    "users", "exercises", "audit_logs", "gym_brandings", "gym_saas_invoices", "gym_plan_histories", "membership_plans",
    "rooms", "employees", "equipment", "equipment_events", "classes", "schedules", "attendance", "bookings",
    "access_logs", "memberships", "payments", "bank_transactions", "checkout_sessions", "invoices",
})


def is_personal_space(user: User) -> bool:
    return user.gym_id is not None and user.gym is not None and user.gym.kind == "personal"


def move_personal_space_to_gym(db: Session, user: User, member: Member, target_gym_id: uuid.UUID) -> None:
    """La persona se hace socia de un gimnasio sin perder su historial: su ficha de socio, rutinas, sesiones,
    series, marcas, medidas y recuperación pasan del espacio personal (un tenant de un solo usuario) al gimnasio.
    Se llama al confirmarse el pago, dentro de su misma transacción: si algo falla no se mueve nada."""
    personal = db.get(Gym, user.gym_id)
    if personal is None or personal.kind != "personal" or member.gym_id != personal.id or member.user_id != user.id:
        raise HTTPException(409, "Tu espacio personal no se puede traspasar")
    if target_gym_id == personal.id:
        return
    db.flush()
    for table in Base.metadata.sorted_tables:
        if table.name in MOVED_TABLES:
            db.execute(update(table).where(table.c.gym_id == personal.id).values(gym_id=target_gym_id))
    # Los ejercicios que creó la persona son suyos y viajan con ella (el resto de `exercises` es del tenant)
    db.execute(update(Exercise).where(Exercise.owner_member_id == member.id).values(gym_id=target_gym_id))
    db.expire(member)
    member.status, member.joined_at = "active", date.today()
    user.gym_id = target_gym_id
    personal.is_active = False      # el espacio personal queda vacío y deja de usarse
    db.flush()
    audit.record(db, action="personal_space.joined_gym", entity_type="member", entity_id=member.id, actor_user_id=user.id,
                 gym_id=target_gym_id, details={"from_personal_gym_id": str(personal.id)})
