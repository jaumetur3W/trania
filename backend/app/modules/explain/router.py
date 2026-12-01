import uuid

from fastapi import APIRouter, Depends, HTTPException

from app.core.deps import DbSession, require
from app.core.permissions import Permission
from app.core.plans_guard import ensure_plan_feature
from app.core.tenancy import member_of
from app.models import Exercise, User
from app.modules.explain import service
from app.modules.explain.schemas import ExercisePlateauAnalysisOut, RoutineExplanationOut

router = APIRouter(prefix="/me/explain", tags=["explainability"])
SELF = Depends(require(Permission.WORKOUTS_SELF))


def _member(db, user: User):
    member = member_of(db, user)
    if member is None or member.status != "active":
        raise HTTPException(404, "Tu cuenta de usuario no está vinculada a una ficha de socio activa.")
    ensure_plan_feature(db, member.gym_id, "explainability")
    return member


@router.get("/routine", response_model=RoutineExplanationOut)
def explain_my_routine(db: DbSession, user: User = SELF) -> RoutineExplanationOut:
    """Por qué tu rutina activa es como es: decisiones razonadas del generador determinista."""
    out = service.explain_active_plan(db, _member(db, user))
    if out is None:
        raise HTTPException(404, "No tienes una rutina activa asignada.")
    return out


@router.get("/exercises/{exercise_id}", response_model=ExercisePlateauAnalysisOut)
def analyze_my_exercise(exercise_id: uuid.UUID, db: DbSession, user: User = SELF) -> ExercisePlateauAnalysisOut:
    """Progreso y posible estancamiento de un ejercicio, con motivos del motor de progresión."""
    member = _member(db, user)
    ex = db.get(Exercise, exercise_id)
    if ex is None or (ex.gym_id is not None and ex.gym_id != member.gym_id) or (
            ex.owner_member_id is not None and ex.owner_member_id != member.id):
        raise HTTPException(404, "Ejercicio no encontrado.")
    return service.analyze_exercise(db, member, ex)
