import re
import unicodedata
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.core import audit
from app.core.deps import (
    CurrentUser,
    DbSession,
    can_access_gym,
    has_permission,
    is_superadmin,
    require,
)
from app.core.permissions import Permission, Role
from app.core.plans_guard import get_gym_plan_usage
from app.core.security import hash_password
from app.models import Equipment, Gym, Role as RoleModel, Room, User
from app.modules.gyms.schemas import GymCreate, GymOut, GymUpdate, PlanTierUpdate, PlanUsageOut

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
        return list(db.scalars(select(Gym).order_by(Gym.name)))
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


@router.patch("/{gym_id}/plan-tier", response_model=GymOut)
def update_plan_tier(gym_id: uuid.UUID, body: PlanTierUpdate, db: DbSession, user: CurrentUser) -> Gym:
    if not is_superadmin(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solo SUPERADMIN puede modificar el plan comercial")
    gym = _get_visible_gym(db, user, gym_id)
    gym.plan_tier = body.plan_tier
    gym.plan_expires_at = body.plan_expires_at
    audit.record(
        db,
        action="gym.update_plan_tier",
        entity_type="gym",
        entity_id=gym.id,
        actor_user_id=user.id,
        gym_id=gym.id,
        details={"plan_tier": body.plan_tier},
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
