import uuid

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from trania_engines import swap as sw
from trania_engines.notes import effective_limitations

from app.models import Exercise, ExerciseLog, Member, SetLog, SportProfile, WorkoutLog
from app.modules.facilities.availability import operational_equipment
from app.modules.swap.schemas import SwapOptionOut, SwapOptionsOut
from app.modules.training.service import to_spec, visible_exercises


def swap_options(db: Session, member: Member, exercise_log_id: uuid.UUID) -> SwapOptionsOut:
    """Alternativas para un ejercicio de la sesión abierta, según el material OPERATIVO del gimnasio del socio."""
    log = db.scalar(select(WorkoutLog).where(
        WorkoutLog.member_id == member.id, WorkoutLog.gym_id == member.gym_id, WorkoutLog.status == "in_progress"))
    if log is None:
        raise HTTPException(404, "No tienes ninguna sesión en curso")
    el = db.get(ExerciseLog, exercise_log_id)
    if el is None or el.workout_log_id != log.id or el.gym_id != member.gym_id:
        raise HTTPException(404, "Ejercicio no encontrado en la sesión")
    if db.scalar(select(func.count(SetLog.id)).where(SetLog.exercise_log_id == el.id)):
        raise HTTPException(409, "Ya has registrado series de este ejercicio; no se puede sustituir")

    current = db.get(Exercise, el.exercise_id)
    ops = operational_equipment(db, member.gym_id)
    available = set(ops.available)
    prof = db.scalar(select(SportProfile).where(SportProfile.member_id == member.id))
    limitations: set[str] = set()
    if prof:  # misma restricción que `substitute`: lo que se sugiere debe poder aceptarse después
        available &= set(prof.equipment) | {"bodyweight"}
        limitations = set(effective_limitations(prof.limitations, prof.limitations_note))
    # La sustitución debe conservar el músculo principal (regla del endpoint `substitute`).
    candidates = [to_spec(e) for e in db.scalars(visible_exercises(member.gym_id)) if e.primary_muscle == current.primary_muscle]

    res = sw.rank_swap_options(
        to_spec(current), candidates, available, limitations=limitations,
        max_difficulty={"beginner": 1, "intermediate": 2, "advanced": 3}.get(prof.experience_level if prof else "intermediate", 2),
        exclude_ids={str(e) for e in (el.substituted_for_exercise_id,) if e},
    )
    # El actual puede "faltar" por el perfil del socio y no por una avería: la incidencia es solo la del gimnasio.
    broken = [t for t in current.equipment if t in ops.blocked]
    return SwapOptionsOut(
        exercise_log_id=el.id, current_exercise_id=current.id, current_exercise_name=current.name,
        equipment_incident=bool(broken), missing_equipment=list(res.missing_equipment),
        out_of_service=sorted({n for t in current.equipment for n in ops.out_of_service.get(t, [])}),
        options=[SwapOptionOut(
            exercise_id=uuid.UUID(o.exercise_id), name=o.name, score=o.score, same_pattern=o.same_pattern,
            same_primary=o.same_primary, free_weight=o.free_weight, equipment=list(o.equipment), reasons=list(o.reasons))
            for o in res.options],
        engine_version=res.version)
