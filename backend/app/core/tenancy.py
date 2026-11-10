"""Utilidades de multi-tenancy compartidas por los módulos de gestión."""
import uuid
from typing import Annotated, TypeVar

from fastapi import Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import CurrentUser, DbSession, can_access_gym, is_superadmin
from app.models import Employee, Gym, Member, User

T = TypeVar("T")


def gym_context(
    actor: CurrentUser, db: DbSession, gym_id: Annotated[uuid.UUID | None, Query()] = None
) -> uuid.UUID:
    """Gimnasio sobre el que se opera. Usuarios de gimnasio: siempre el suyo (ignoran ?gym_id).
    SUPERADMIN: debe indicarlo con ?gym_id=."""
    if not is_superadmin(actor):
        if actor.gym_id is None:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Aún no perteneces a ningún gimnasio")
        return actor.gym_id
    if gym_id is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "SUPERADMIN debe indicar ?gym_id=")
    if db.get(Gym, gym_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Gimnasio no encontrado")
    return gym_id


GymId = Annotated[uuid.UUID, Depends(gym_context)]


def get_scoped(db: Session, model: type[T], obj_id: uuid.UUID, actor: User, what: str) -> T:
    """Carga por id; 404 si no existe, está borrado o pertenece a otro gimnasio."""
    obj = db.get(model, obj_id)
    if obj is None or getattr(obj, "deleted_at", None) is not None or not can_access_gym(
        actor, obj.gym_id
    ):
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"{what} no encontrado")
    return obj


def get_in_gym(db: Session, model: type[T], obj_id: uuid.UUID | None, gym_id: uuid.UUID, what: str) -> T:
    """Valida que una referencia (FK enviada por el cliente) pertenece al gimnasio de trabajo."""
    obj = db.get(model, obj_id) if obj_id else None
    if obj is None or obj.gym_id != gym_id or getattr(obj, "deleted_at", None) is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"{what} no encontrado")
    return obj


def employee_of(db: Session, user: User, gym_id: uuid.UUID | None = None) -> Employee | None:
    target_gym = gym_id or user.gym_id
    stmt = select(Employee).where(Employee.user_id == user.id, Employee.deleted_at.is_(None))
    if target_gym is not None:
        stmt = stmt.where(Employee.gym_id == target_gym)
    return db.scalar(stmt.order_by(Employee.created_at.desc()))


def member_of(db: Session, user: User, gym_id: uuid.UUID | None = None) -> Member | None:
    target_gym = gym_id or user.gym_id
    stmt = select(Member).where(Member.user_id == user.id, Member.deleted_at.is_(None))
    if target_gym is not None:
        stmt = stmt.where(Member.gym_id == target_gym)
    return db.scalar(stmt.order_by(Member.created_at.desc()))
