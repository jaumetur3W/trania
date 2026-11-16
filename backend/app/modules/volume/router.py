import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.deps import DbSession, require
from app.core.permissions import Permission
from app.core.tenancy import member_of
from app.models import User
from app.modules.members.router import _visible as visible_member
from app.modules.volume import service
from app.modules.volume.schemas import WeeklyVolumeOut

router = APIRouter(tags=["volume"])
WEEK = Query(None, description="Cualquier fecha de la semana deseada (por defecto, la actual); la semana empieza en lunes")


@router.get("/me/volume/weekly", response_model=WeeklyVolumeOut)
def my_weekly_volume(db: DbSession, week: date | None = WEEK,
                     user: User = Depends(require(Permission.WORKOUTS_SELF))) -> WeeklyVolumeOut:
    member = member_of(db, user)
    if member is None or member.status != "active":
        raise HTTPException(403, "Tu cuenta no está vinculada a un socio activo")
    return service.weekly_volume(db, member, week)


@router.get("/members/{member_id}/volume/weekly", response_model=WeeklyVolumeOut)
def member_weekly_volume(member_id: uuid.UUID, db: DbSession, week: date | None = WEEK,
                         actor: User = Depends(require(Permission.WORKOUTS_READ))) -> WeeklyVolumeOut:
    """Panel del entrenador: solo socios de su ámbito (404 si no son visibles para él)."""
    return service.weekly_volume(db, visible_member(db, actor, member_id), week)
