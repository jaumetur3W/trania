import uuid
from dataclasses import asdict
from datetime import date

from fastapi import HTTPException
from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session
from trania_engines.catalog import AthleteProfile, ExerciseSpec, prettify
from trania_engines.rest import recommended_rest
from trania_engines.routine import generate_plan
from trania_engines.timing import estimate_minutes

from app.models import (
    Exercise,
    Member,
    SportProfile,
    WorkoutExercise,
    WorkoutPlan,
    WorkoutSession,
)
from app.modules.training.schemas import PlanExerciseOut, PlanOut, PlanSessionOut, SessionEditIn

# Días de la semana (0 = lunes) por defecto según cuántas sesiones tiene la rutina; el usuario puede cambiarlos.
_DEFAULT_WEEKDAYS = {1: (0,), 2: (0, 3), 3: (0, 2, 4), 4: (0, 1, 3, 4), 5: (0, 1, 2, 3, 4), 6: (0, 1, 2, 3, 4, 5)}


def default_weekdays(n: int) -> tuple[int, ...]:
    return _DEFAULT_WEEKDAYS.get(n, tuple(range(7)))[:n]


GOAL_LABEL = {"hypertrophy": "Hipertrofia", "strength": "Fuerza", "fat_loss": "Pérdida de grasa",
              "reconditioning": "Reacondicionamiento", "maintenance": "Mantenimiento"}


def visible_exercises(gym_id: uuid.UUID | None, member_id: uuid.UUID | None = None):
    """Catálogo global + ejercicios propios del gimnasio (si se indica) + los que creó el socio `member_id`.
    Sin `member_id` no entra ningún ejercicio privado: así el generador y las sustituciones nunca los proponen."""
    cond = Exercise.gym_id.is_(None) if gym_id is None else or_(Exercise.gym_id.is_(None), Exercise.gym_id == gym_id)
    owner = Exercise.owner_member_id.is_(None)
    if member_id is not None:
        owner = or_(owner, Exercise.owner_member_id == member_id)
    return select(Exercise).where(cond, owner, Exercise.is_active.is_(True))


def to_spec(e: Exercise) -> ExerciseSpec:
    return ExerciseSpec(
        id=str(e.id), name=e.name, primary=e.primary_muscle, secondary=tuple(e.secondary_muscles),
        pattern=e.movement_pattern, type=e.exercise_type, equipment=tuple(e.equipment), difficulty=e.difficulty,
        joint_stress=tuple(e.joint_stress), reps_range=(e.reps_min, e.reps_max), rest_seconds=e.rest_seconds,
        rir=e.rir_recommended,
    )


def age_of(member: Member) -> int | None:
    if not member.birth_date:
        return None
    t = date.today()
    return t.year - member.birth_date.year - ((t.month, t.day) < (member.birth_date.month, member.birth_date.day))


def generate_for_member(db: Session, member: Member, profile: SportProfile, actor_id: uuid.UUID | None,
                        name: str | None = None) -> WorkoutPlan:
    exercises = list(db.scalars(visible_exercises(member.gym_id)))
    if not exercises:  # no es un problema del perfil del socio: falta cargar el catálogo en el servidor
        raise HTTPException(503, "El catálogo de ejercicios no está cargado en el servidor. "
                                 "Avisa al administrador para que lo cargue (python -m app.cli seed-exercises).")
    by_id = {str(e.id): e for e in exercises}
    athlete = AthleteProfile(
        goal=profile.goal, level=profile.experience_level, days_per_week=profile.days_per_week,
        session_minutes=profile.session_minutes, equipment=frozenset(profile.equipment),
        limitations=frozenset(profile.limitations), limitations_note=profile.limitations_note,
        disliked=frozenset(str(i) for i in profile.disliked_exercise_ids),
        preferred=frozenset(str(i) for i in profile.preferred_exercise_ids), age=age_of(member),
    )
    plan = generate_plan(athlete, [to_spec(e) for e in exercises])
    if not any(s.exercises for s in plan.sessions):
        raise HTTPException(422, "No se pudo generar ninguna rutina con el material y las limitaciones indicados")
    sessions = [s for s in plan.sessions if s.exercises]

    db.execute(update(WorkoutPlan).where(WorkoutPlan.member_id == member.id, WorkoutPlan.status == "active")
               .values(status="archived"))
    db.flush()
    params = {k: (sorted(v) if isinstance(v, frozenset) else v) for k, v in asdict(athlete).items()}
    row = WorkoutPlan(
        gym_id=member.gym_id, member_id=member.id, status="active", goal=profile.goal,
        name=name or f"Rutina de {GOAL_LABEL[profile.goal].lower()} · {len(sessions)} días",
        generator_version=plan.version, params=params, created_by=actor_id,
        rationale=[{"code": d.code, "message": d.message} for d in plan.rationale],
        warnings=plan.warnings, weekly_sets={k: round(v, 1) for k, v in plan.weekly_sets.items()},
    )
    db.add(row)
    db.flush()
    weekdays = default_weekdays(len(sessions))
    for i, s in enumerate(sessions):
        ws = WorkoutSession(gym_id=member.gym_id, plan_id=row.id, day_index=i + 1, weekday=weekdays[i], name=s.name,
                            focus=s.focus, est_minutes=s.est_minutes)
        db.add(ws)
        db.flush()
        for pos, pe in enumerate(s.exercises, start=1):
            db.add(WorkoutExercise(
                gym_id=member.gym_id, session_id=ws.id, exercise_id=by_id[pe.exercise_id].id, position=pos,
                role=pe.role, sets=pe.sets, reps_min=pe.reps_min, reps_max=pe.reps_max,
                rest_seconds=pe.rest_seconds, rir_target=pe.rir, justification=pe.justification))
    return row


def _shown_minutes(session: WorkoutSession, exercises: list[PlanExerciseOut]) -> int:
    """Duración que ve el usuario: se recalcula con la fórmula actual (4 s/rep + descansos + calentamiento, múltiplo
    de 5) para que las rutinas generadas con una fórmula anterior también se muestren bien."""
    if not exercises:
        return session.est_minutes
    return estimate_minutes((e.sets, e.reps_min, e.reps_max, e.rest_seconds) for e in exercises)


def plan_out(db: Session, plan: WorkoutPlan) -> PlanOut:
    sessions = list(db.scalars(select(WorkoutSession).where(WorkoutSession.plan_id == plan.id)
                               .order_by(WorkoutSession.day_index)))
    rows = db.execute(
        select(WorkoutExercise, Exercise.name, Exercise.primary_muscle)
        .join(Exercise, Exercise.id == WorkoutExercise.exercise_id)
        .where(WorkoutExercise.session_id.in_([s.id for s in sessions]))
        .order_by(WorkoutExercise.position)).all()
    by_session: dict[uuid.UUID, list[PlanExerciseOut]] = {}
    for we, name, muscle in rows:
        by_session.setdefault(we.session_id, []).append(PlanExerciseOut(
            id=we.id, exercise_id=we.exercise_id, exercise_name=name, primary_muscle=muscle, position=we.position,
            role=we.role, sets=we.sets, reps_min=we.reps_min, reps_max=we.reps_max, rest_seconds=we.rest_seconds,
            rir_target=we.rir_target, justification=prettify(we.justification) or None))
    return PlanOut(
        id=plan.id, member_id=plan.member_id, name=plan.name, goal=plan.goal, status=plan.status,
        generator_version=plan.generator_version, created_at=plan.created_at,
        rationale=[{**d, "message": prettify(d.get("message"))} for d in plan.rationale],
        warnings=[prettify(w) for w in plan.warnings or []], weekly_sets=plan.weekly_sets, params=plan.params,
        sessions=[PlanSessionOut(id=s.id, day_index=s.day_index, weekday=s.weekday, name=s.name, focus=s.focus,
                                 est_minutes=_shown_minutes(s, by_session.get(s.id, [])), status=s.status,
                                 exercises=by_session.get(s.id, []))
                  for s in sessions])


def edit_session(db: Session, plan: WorkoutPlan, session: WorkoutSession, body: SessionEditIn) -> None:
    """Aplica la edición de una sesión: quita, añade y reordena ejercicios, cambia series y repeticiones y el día.
    Los ejercicios que se conservan se actualizan en su sitio, así que su historial de registros sigue enlazado."""
    existing = {we.id: we for we in db.scalars(select(WorkoutExercise).where(WorkoutExercise.session_id == session.id))}
    kept = [e.id for e in body.exercises if e.id is not None]
    if len(set(kept)) != len(kept) or not set(kept) <= existing.keys():
        raise HTTPException(422, "Algún ejercicio no pertenece a esta sesión")
    new_ids = [e.exercise_id for e in body.exercises if e.id is None]
    catalog = {x.id: x for x in db.scalars(visible_exercises(plan.gym_id, plan.member_id).where(Exercise.id.in_(new_ids)))} if new_ids else {}
    if set(new_ids) - catalog.keys():
        raise HTTPException(422, "Algún ejercicio no existe en tu biblioteca")
    final = [existing[e.id].exercise_id if e.id is not None else e.exercise_id for e in body.exercises]
    if len(set(final)) != len(final):
        raise HTTPException(422, "Un ejercicio no puede repetirse en la misma sesión")

    for we in existing.values():
        if we.id not in kept:
            db.delete(we)
    db.flush()
    for pos, item in enumerate(body.exercises, start=1):
        if item.id is not None:
            we = existing[item.id]
            we.position, we.sets, we.reps_min, we.reps_max = pos, item.sets, item.reps_min, item.reps_max
        else:
            ex = catalog[item.exercise_id]
            kind = "isolation" if ex.exercise_type == "isolation" else "secondary"
            db.add(WorkoutExercise(
                gym_id=plan.gym_id, session_id=session.id, exercise_id=ex.id, position=pos, role="accessory",
                sets=item.sets, reps_min=item.reps_min, reps_max=item.reps_max, rir_target=ex.rir_recommended,
                rest_seconds=recommended_rest(goal=plan.goal, kind=kind, reps_min=item.reps_min, exercise_rest=ex.rest_seconds),
                justification="Ejercicio que has añadido tú."))
    db.flush()

    if "weekday" in body.model_fields_set:
        if body.weekday is not None:   # si otra sesión ya tenía ese día, se intercambian: no puede haber dos el mismo día
            other = db.scalar(select(WorkoutSession).where(
                WorkoutSession.plan_id == plan.id, WorkoutSession.id != session.id, WorkoutSession.weekday == body.weekday))
            if other is not None:
                other.weekday = session.weekday
        session.weekday = body.weekday
    refresh_plan_totals(db, plan)


def refresh_plan_totals(db: Session, plan: WorkoutPlan) -> None:
    """Recalcula duración y músculos de cada sesión y las series semanales por músculo tras editar la rutina."""
    weekly: dict[str, float] = {}
    for s in db.scalars(select(WorkoutSession).where(WorkoutSession.plan_id == plan.id)):
        rows = db.execute(
            select(WorkoutExercise, Exercise.primary_muscle, Exercise.secondary_muscles)
            .join(Exercise, Exercise.id == WorkoutExercise.exercise_id)
            .where(WorkoutExercise.session_id == s.id)).all()
        s.est_minutes = estimate_minutes((we.sets, we.reps_min, we.reps_max, we.rest_seconds) for we, _, _ in rows)
        s.focus = sorted({primary for _, primary, _ in rows})
        for we, primary, secondary in rows:
            weekly[primary] = weekly.get(primary, 0.0) + we.sets
            for m in secondary:
                weekly[m] = weekly.get(m, 0.0) + 0.5 * we.sets
    plan.weekly_sets = {k: round(v, 1) for k, v in weekly.items()}
