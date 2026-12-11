import re
import unicodedata
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.responses import FileResponse
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from trania_engines.catalog import EQUIPMENT

from app.core import audit
from app.core.deps import CurrentUser, DbSession, is_superadmin, require
from app.core.permissions import Permission
from app.core.tenancy import member_of
from app.models import Exercise, MuscleGroup, User
from app.modules.training.schemas import ExerciseIn, ExerciseOut, ExerciseUpdate, MuscleOut
from app.modules.training.service import visible_exercises
from app.seed import MEDIA_DIR

router = APIRouter(tags=["exercises"])


def slugify(name: str) -> str:
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:70] or "ejercicio"


def _scope_gym(actor: User, gym_id: uuid.UUID | None) -> uuid.UUID | None:
    """Gimnasio cuyo catálogo propio se ve: el del usuario; SUPERADMIN: el indicado o solo el global."""
    return gym_id if is_superadmin(actor) else actor.gym_id


def _own_member_id(db, actor: User) -> uuid.UUID | None:
    m = member_of(db, actor)
    return m.id if m else None


def _visible_or_404(db, actor: User, ex_id: uuid.UUID) -> Exercise:
    ex = db.get(Exercise, ex_id)
    if ex is None or not ex.is_active or not (
        is_superadmin(actor) or ((ex.gym_id is None or ex.gym_id == actor.gym_id)
                                 and (ex.owner_member_id is None or ex.owner_member_id == _own_member_id(db, actor)))
    ):
        raise HTTPException(404, "Ejercicio no encontrado")
    return ex


_MEDIA_NAME = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*\.webp$")


@router.get("/exercise-media/{filename}", include_in_schema=False)
def exercise_media(filename: str) -> FileResponse:
    """Ilustración de un ejercicio (RepDB), servida desde disco: sin servicios externos. Pública, como un recurso estático:
    el nombre solo puede ser `<id>-<pose>[-t].webp`, así que no hay forma de salirse de la carpeta."""
    path = MEDIA_DIR / filename
    if not _MEDIA_NAME.match(filename) or not path.is_file():
        raise HTTPException(404, "Imagen no encontrada")
    return FileResponse(path, media_type="image/webp", headers={"Cache-Control": "public, max-age=2592000, immutable"})


@router.get("/muscle-groups", response_model=list[MuscleOut])
def muscle_groups(db: DbSession, actor: CurrentUser) -> list[MuscleGroup]:
    return list(db.scalars(select(MuscleGroup).order_by(MuscleGroup.name)))


@router.get("/exercises", response_model=list[ExerciseOut])
def list_exercises(
    db: DbSession, actor: User = Depends(require(Permission.EXERCISES_READ)),
    q: str | None = Query(None, max_length=100), muscle: str | None = None, equipment: str | None = None,
    pattern: str | None = None, max_difficulty: int | None = Query(None, ge=1, le=3),
    exercise_type: str | None = None, gym_id: uuid.UUID | None = None, limit: int = 100, offset: int = 0,
) -> list[Exercise]:
    stmt = visible_exercises(_scope_gym(actor, gym_id), _own_member_id(db, actor))
    if q:
        stmt = stmt.where(func.lower(Exercise.name).like(f"%{q.strip().lower()}%"))
    if muscle:
        stmt = stmt.where(or_(Exercise.primary_muscle == muscle, Exercise.secondary_muscles.any(muscle)))
    if equipment:
        stmt = stmt.where(Exercise.equipment.any(equipment))
    if pattern:
        stmt = stmt.where(Exercise.movement_pattern == pattern)
    if max_difficulty:
        stmt = stmt.where(Exercise.difficulty <= max_difficulty)
    if exercise_type:
        stmt = stmt.where(Exercise.exercise_type == exercise_type)
    return list(db.scalars(stmt.order_by(Exercise.primary_muscle, func.lower(Exercise.name))
                           .limit(max(1, min(limit, 300))).offset(max(0, offset))))


@router.get("/exercises/{exercise_id}", response_model=ExerciseOut)
def get_exercise(exercise_id: uuid.UUID, db: DbSession,
                 actor: User = Depends(require(Permission.EXERCISES_READ))) -> Exercise:
    return _visible_or_404(db, actor, exercise_id)


@router.get("/exercises/{exercise_id}/alternatives", response_model=list[ExerciseOut])
def alternatives(exercise_id: uuid.UUID, db: DbSession, available_equipment: list[str] | None = Query(None),
                 avoid_joints: list[str] | None = Query(None), max_difficulty: int | None = Query(None, ge=1, le=3),
                 actor: User = Depends(require(Permission.EXERCISES_READ))) -> list[Exercise]:
    """Ejercicios compatibles para sustituir: mismo músculo principal, ordenados por similitud
    (patrón y tipo iguales, dificultad cercana, material compartido). Filtra por material y articulaciones."""
    ex = _visible_or_404(db, actor, exercise_id)
    equip = set(available_equipment or EQUIPMENT) | {"bodyweight"}
    avoid = set(avoid_joints or [])
    cands = [c for c in db.scalars(visible_exercises(ex.gym_id if not is_superadmin(actor) else ex.gym_id)
                                   .where(Exercise.primary_muscle == ex.primary_muscle, Exercise.id != ex.id))
             if set(c.equipment) <= equip and not (set(c.joint_stress) & avoid)
             and (max_difficulty is None or c.difficulty <= max_difficulty)]
    if not is_superadmin(actor):
        cands = [c for c in cands if c.gym_id is None or c.gym_id == actor.gym_id]

    def score(c: Exercise) -> tuple:
        return (-(3 * (c.movement_pattern == ex.movement_pattern) + 2 * (c.exercise_type == ex.exercise_type)
                  + (abs(c.difficulty - ex.difficulty) <= 1) + len(set(c.equipment) & set(ex.equipment))), c.name)

    return sorted(cands, key=score)[:8]


def free_slug(db, gym_id: uuid.UUID | None, name: str) -> str:
    """Slug libre en el catálogo global (`gym_id` None) o en el de un gimnasio."""
    base = slugify(name)
    scope = Exercise.gym_id.is_(None) if gym_id is None else Exercise.gym_id == gym_id
    taken = set(db.scalars(select(Exercise.slug).where(scope, Exercise.slug.like(f"{base}%"))))
    return base if base not in taken else next(f"{base}-{n}" for n in range(2, 1000) if f"{base}-{n}" not in taken)


def _check_write(actor: User, ex: Exercise) -> None:
    ex_gym = ex.gym_id
    if ex.owner_member_id is not None and not is_superadmin(actor):   # privado de un socio: el gimnasio no lo toca
        raise HTTPException(404, "Ejercicio no encontrado")
    if ex_gym is None and not is_superadmin(actor):
        raise HTTPException(403, "El catálogo global solo lo modifica SUPERADMIN")
    if ex_gym is not None and not is_superadmin(actor) and ex_gym != actor.gym_id:
        raise HTTPException(404, "Ejercicio no encontrado")


@router.post("/exercises", response_model=ExerciseOut, status_code=201)
def create_exercise(body: ExerciseIn, db: DbSession, gym_id: uuid.UUID | None = None,
                    actor: User = Depends(require(Permission.EXERCISES_MANAGE))) -> Exercise:
    """ADMIN crea ejercicios propios de su gimnasio. SUPERADMIN: con ?gym_id= en un gimnasio; sin él, en el catálogo global."""
    target = actor.gym_id if not is_superadmin(actor) else gym_id
    ex = Exercise(gym_id=target, slug=free_slug(db, target, body.name), **body.model_dump())
    db.add(ex)
    try:
        db.flush()
    except IntegrityError:  # carrera con otra petición que tomó el mismo slug
        db.rollback()
        raise HTTPException(409, "Ya existe un ejercicio con un nombre equivalente; reinténtalo") from None
    audit.record(db, action="exercise.create", entity_type="exercise", entity_id=ex.id, actor_user_id=actor.id, gym_id=target)
    db.commit()
    return ex


@router.patch("/exercises/{exercise_id}", response_model=ExerciseOut)
def update_exercise(exercise_id: uuid.UUID, body: ExerciseUpdate, db: DbSession,
                    actor: User = Depends(require(Permission.EXERCISES_MANAGE))) -> Exercise:
    ex = db.get(Exercise, exercise_id)
    if ex is None:
        raise HTTPException(404, "Ejercicio no encontrado")
    _check_write(actor, ex)
    changes = body.model_dump(exclude_unset=True)
    for k, v in changes.items():
        setattr(ex, k, v)
    audit.record(db, action="exercise.update", entity_type="exercise", entity_id=ex.id, actor_user_id=actor.id,
                 gym_id=ex.gym_id, details={"fields": sorted(changes)})
    db.commit()
    return ex


@router.delete("/exercises/{exercise_id}", status_code=204)
def deactivate_exercise(exercise_id: uuid.UUID, db: DbSession,
                        actor: User = Depends(require(Permission.EXERCISES_MANAGE))) -> Response:
    """Desactiva (no borra): las rutinas ya generadas conservan su referencia."""
    ex = db.get(Exercise, exercise_id)
    if ex is None:
        raise HTTPException(404, "Ejercicio no encontrado")
    _check_write(actor, ex)
    ex.is_active = False
    audit.record(db, action="exercise.deactivate", entity_type="exercise", entity_id=ex.id, actor_user_id=actor.id, gym_id=ex.gym_id)
    db.commit()
    return Response(status_code=204)

