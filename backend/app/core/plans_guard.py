import uuid

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.plans_config import get_plan_definition
from app.models import Employee, Gym, Member


def get_gym_plan_usage(db: Session, gym: Gym) -> dict:
    plan_def = get_plan_definition(gym.plan_tier)

    # Contar socios activos (no eliminados y status == 'active')
    active_members = db.scalar(
        select(func.count(Member.id)).where(
            Member.gym_id == gym.id,
            Member.deleted_at.is_(None),
            Member.status == "active",
        )
    ) or 0

    # Contar entrenadores activos
    active_trainers = db.scalar(
        select(func.count(Employee.id)).where(
            Employee.gym_id == gym.id,
            Employee.deleted_at.is_(None),
            Employee.is_trainer.is_(True),
        )
    ) or 0

    members_reached = plan_def.max_members is not None and active_members >= plan_def.max_members
    trainers_reached = plan_def.max_trainers is not None and active_trainers >= plan_def.max_trainers

    return {
        "gym_id": gym.id,
        "gym_name": gym.name,
        "plan_tier": gym.plan_tier,
        "plan_name": plan_def.name,
        "active_members": active_members,
        "max_members": plan_def.max_members,
        "members_quota_reached": members_reached,
        "active_trainers": active_trainers,
        "max_trainers": plan_def.max_trainers,
        "trainers_quota_reached": trainers_reached,
        "features": plan_def.features,
    }


def ensure_can_add_member(db: Session, gym_id: uuid.UUID) -> None:
    gym = db.get(Gym, gym_id)
    if gym is None:
        return
    plan_def = get_plan_definition(gym.plan_tier)
    if plan_def.max_members is None:
        return
    active_members = db.scalar(
        select(func.count(Member.id)).where(
            Member.gym_id == gym.id,
            Member.deleted_at.is_(None),
            Member.status == "active",
        )
    ) or 0
    if active_members >= plan_def.max_members:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                f"Límite de socios alcanzado para el plan {plan_def.name.upper()} "
                f"(máximo {plan_def.max_members} socios activos). "
                f"Actualiza el plan comercial del gimnasio a PRO o ELITE para continuar añadiendo socios."
            ),
        )


def ensure_can_add_trainer(db: Session, gym_id: uuid.UUID) -> None:
    gym = db.get(Gym, gym_id)
    if gym is None:
        return
    plan_def = get_plan_definition(gym.plan_tier)
    if plan_def.max_trainers is None:
        return
    active_trainers = db.scalar(
        select(func.count(Employee.id)).where(
            Employee.gym_id == gym.id,
            Employee.deleted_at.is_(None),
            Employee.is_trainer.is_(True),
        )
    ) or 0
    if active_trainers >= plan_def.max_trainers:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                f"Límite de entrenadores alcanzado para el plan {plan_def.name.upper()} "
                f"(máximo {plan_def.max_trainers} entrenadores activos). "
                f"Actualiza el plan comercial del gimnasio a PRO o ELITE para continuar añadiendo entrenadores."
            ),
        )


def ensure_plan_feature(db: Session, gym_id: uuid.UUID, feature: str) -> None:
    gym = db.get(Gym, gym_id)
    if gym is None:
        return
    plan_def = get_plan_definition(gym.plan_tier)
    if feature not in plan_def.features:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                f"La funcionalidad '{feature}' no está incluida en el plan comercial actual ({plan_def.name}). "
                f"Por favor, actualiza a un plan superior (PRO o ELITE) para desbloquearla."
            ),
        )
