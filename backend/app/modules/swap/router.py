from fastapi import APIRouter, Depends, HTTPException

from app.core.deps import DbSession, require
from app.core.permissions import Permission
from app.core.tenancy import member_of
from app.models import User
from app.modules.swap import service
from app.modules.swap.schemas import SwapOptionsIn, SwapOptionsOut

router = APIRouter(tags=["swap"])


@router.post("/me/workouts/current/swap-options", response_model=SwapOptionsOut)
def swap_options(body: SwapOptionsIn, db: DbSession, user: User = Depends(require(Permission.WORKOUTS_SELF))) -> SwapOptionsOut:
    """Smart Swap: alternativas válidas con el material operativo del gimnasio (peso libre si la máquina está averiada)."""
    member = member_of(db, user)
    if member is None or member.status != "active":
        raise HTTPException(403, "Tu cuenta no está vinculada a un socio activo")
    return service.swap_options(db, member, body.exercise_log_id)
