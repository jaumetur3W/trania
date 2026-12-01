"""Ejercicios que crea un socio y su revisión para ampliar el catálogo global.

1. El socio crea un ejercicio que no está en la biblioteca. Es PRIVADO: solo lo ve él y puede usarlo enseguida en su
   rutina. El generador, las sustituciones y el Smart Swap no lo proponen: nadie ha revisado qué articulaciones carga.
2. El SUPERADMIN ve las propuestas sin ningún dato de quién las creó, completa la ficha y aprueba o rechaza.
3. Al aprobar, el MISMO ejercicio pasa al catálogo global (sin dueño ni gimnasio): la rutina y el historial de quien lo
   creó siguen enlazados y no aparece duplicado. Al rechazar, sigue siendo privado y su creador lo conserva.
"""
import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select

from app.core import audit
from app.core.deps import DbSession, is_superadmin, require
from app.core.permissions import Permission
from app.core.tenancy import member_of
from app.models import Exercise, User
from app.modules.training.exercises import free_slug, slugify
from app.modules.training.schemas import (
    CustomExerciseIn,
    ExerciseIn,
    ExerciseOut,
    ExerciseProposalOut,
)
from app.modules.training.service import visible_exercises

router = APIRouter(tags=["custom-exercises"])

MAX_PER_MEMBER = 50


def _same_name(name: str):
    return func.lower(Exercise.name) == name.lower()


@router.post("/me/exercises", response_model=ExerciseOut, status_code=201, tags=["me"])
def create_my_exercise(body: CustomExerciseIn, db: DbSession,
                       user: User = Depends(require(Permission.WORKOUTS_SELF))) -> Exercise:
    """Crea un ejercicio propio (privado) y lo deja pendiente de revisión para el catálogo general."""
    member = member_of(db, user)
    if member is None or member.status != "active":
        raise HTTPException(403, "Tu cuenta no está vinculada a un socio activo")
    if db.scalar(visible_exercises(member.gym_id, member.id).where(_same_name(body.name)).limit(1)) is not None:
        raise HTTPException(409, f"Ya tienes «{body.name}» en tu biblioteca: búscalo por su nombre")
    if db.scalar(select(func.count(Exercise.id)).where(Exercise.owner_member_id == member.id)) >= MAX_PER_MEMBER:
        raise HTTPException(409, f"Has llegado al máximo de {MAX_PER_MEMBER} ejercicios propios")
    compound = body.exercise_type == "compound"
    ex = Exercise(
        gym_id=member.gym_id, owner_member_id=member.id, review_status="pending",
        # sufijo aleatorio: dos socios pueden usar el mismo nombre y el ejercicio puede cambiar de gimnasio con su dueño
        slug=f"{slugify(body.name)[:60]}-{uuid.uuid4().hex[:12]}",
        movement_pattern="custom", difficulty=2, rest_seconds=120 if compound else 90, rir_recommended=2,
        reps_min=8, reps_max=12, **body.model_dump(),
    )
    db.add(ex)
    db.flush()
    audit.record(db, action="exercise.propose", entity_type="exercise", entity_id=ex.id, actor_user_id=user.id,
                 gym_id=member.gym_id)
    db.commit()
    return ex


# ------------------------------------------------------------------ revisión (SUPERADMIN)
def _reviewer(actor: User = Depends(require(Permission.EXERCISES_MANAGE))) -> User:
    if not is_superadmin(actor):
        raise HTTPException(403, "Las propuestas solo las revisa SUPERADMIN")
    return actor


def _pending_or_404(db, ex_id: uuid.UUID) -> Exercise:
    ex = db.get(Exercise, ex_id, with_for_update=True)
    if ex is None or ex.owner_member_id is None:
        raise HTTPException(404, "Propuesta no encontrada")
    if ex.review_status != "pending":
        raise HTTPException(409, "Esta propuesta ya está revisada")
    return ex


@router.get("/platform/exercise-proposals", response_model=list[ExerciseProposalOut])
def proposals(db: DbSession, actor: User = Depends(_reviewer)) -> list[ExerciseProposalOut]:
    """Pendientes de revisar, las más antiguas primero. No incluyen quién las creó ni en qué gimnasio.
    `same_name_count` cuenta las pendientes con el mismo nombre: cuanto más alto, más gente lo echa en falta."""
    rows = list(db.scalars(select(Exercise).where(Exercise.review_status == "pending", Exercise.owner_member_id.is_not(None),
                                                  Exercise.is_active.is_(True)).order_by(Exercise.created_at)))
    counts: dict[str, int] = {}
    for e in rows:
        counts[e.name.lower()] = counts.get(e.name.lower(), 0) + 1
    return [ExerciseProposalOut(
        id=e.id, name=e.name, description=e.description, primary_muscle=e.primary_muscle, equipment=e.equipment,
        exercise_type=e.exercise_type, created_at=e.created_at, same_name_count=counts[e.name.lower()]) for e in rows]


@router.post("/platform/exercise-proposals/{exercise_id}/approve", response_model=ExerciseOut)
def approve(exercise_id: uuid.UUID, body: ExerciseIn, db: DbSession, actor: User = Depends(_reviewer)) -> Exercise:
    """Publica la propuesta en el catálogo global con la ficha completa y revisada que se envía."""
    ex = _pending_or_404(db, exercise_id)
    if db.scalar(select(Exercise.id).where(Exercise.gym_id.is_(None), _same_name(body.name)).limit(1)) is not None:
        raise HTTPException(409, f"El catálogo general ya tiene «{body.name}»: rechaza la propuesta o cambia el nombre")
    slug = free_slug(db, None, body.name)
    for k, v in body.model_dump().items():
        setattr(ex, k, v)
    ex.slug, ex.gym_id, ex.owner_member_id, ex.review_status = slug, None, None, "approved"
    audit.record(db, action="exercise.proposal_approve", entity_type="exercise", entity_id=ex.id, actor_user_id=actor.id)
    db.commit()
    return ex


@router.post("/platform/exercise-proposals/{exercise_id}/reject", response_model=ExerciseOut)
def reject(exercise_id: uuid.UUID, db: DbSession, actor: User = Depends(_reviewer)) -> Exercise:
    ex = _pending_or_404(db, exercise_id)
    ex.review_status = "rejected"
    audit.record(db, action="exercise.proposal_reject", entity_type="exercise", entity_id=ex.id, actor_user_id=actor.id,
                 gym_id=ex.gym_id)
    db.commit()
    return ex
