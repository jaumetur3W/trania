import uuid
from datetime import UTC, date, datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session
from trania_engines import progression as pg
from trania_engines.catalog import prettify

from app.models import (
    Exercise,
    ExerciseLog,
    Member,
    PersonalRecord,
    Recommendation,
    SetLog,
    SportProfile,
    WorkoutExercise,
    WorkoutLog,
    WorkoutPlan,
    WorkoutSession,
)
from app.modules.facilities.availability import OperationalEquipment, operational_equipment
from app.modules.tracking.schemas import (
    ExerciseLogOut,
    LastSession,
    LoadHint,
    PastSet,
    RecommendationOut,
    SetOut,
    WorkoutLogOut,
)
from app.modules.training.service import session_conditioning, visible_exercises

LOWER_BODY = {"quads", "hamstrings", "glutes", "calves"}
HISTORY_WINDOW = 8


def _f(x) -> float | None:
    return None if x is None else float(x)


# ------------------------------------------------------------------ inicio
def start_workout(db: Session, member: Member, session_id: uuid.UUID) -> WorkoutLog:
    ws = db.get(WorkoutSession, session_id)
    plan = db.get(WorkoutPlan, ws.plan_id) if ws else None
    if ws is None or plan is None or plan.member_id != member.id or plan.status != "active":
        raise HTTPException(404, "Sesión no encontrada en tu rutina activa")
    open_log = db.scalar(select(WorkoutLog).where(WorkoutLog.member_id == member.id, WorkoutLog.status == "in_progress"))
    if open_log is not None:
        if open_log.session_id == ws.id:
            return open_log  # idempotente: continuar la sesión abierta
        raise HTTPException(409, f"Ya tienes una sesión en curso («{open_log.session_name}»). Termínala o abandónala antes.")
    log = WorkoutLog(gym_id=member.gym_id, member_id=member.id, plan_id=plan.id, session_id=ws.id, session_name=ws.name)
    db.add(log)
    db.flush()
    for we in db.scalars(select(WorkoutExercise).where(WorkoutExercise.session_id == ws.id).order_by(WorkoutExercise.position)):
        db.add(ExerciseLog(gym_id=member.gym_id, workout_log_id=log.id, workout_exercise_id=we.id, exercise_id=we.exercise_id,
                           position=we.position, target_sets=we.sets, reps_min=we.reps_min, reps_max=we.reps_max,
                           rest_seconds=we.rest_seconds, rir_target=we.rir_target))
    return log


FREE_WORKOUT_NAME = "Entrenamiento libre"


def _add_exercise(db: Session, log: WorkoutLog, ex: Exercise, position: int) -> ExerciseLog:
    """Ejercicio de un entrenamiento libre: la instantánea de lo previsto sale de los valores orientativos del catálogo."""
    el = ExerciseLog(gym_id=log.gym_id, workout_log_id=log.id, exercise_id=ex.id, position=position,
                     target_sets=max(1, (ex.sets_min + ex.sets_max) // 2), reps_min=ex.reps_min, reps_max=ex.reps_max,
                     rest_seconds=ex.rest_seconds, rir_target=ex.rir_recommended)
    db.add(el)
    return el


def add_free_exercise(db: Session, log: WorkoutLog, exercise_id: uuid.UUID) -> ExerciseLog:
    if log.source != "free":
        raise HTTPException(409, "Solo se pueden añadir ejercicios a un entrenamiento libre")
    # Aislamiento multi-tenant: catálogo global o propio del gimnasio de la sesión
    ex = db.scalar(visible_exercises(log.gym_id, log.member_id).where(Exercise.id == exercise_id))
    if ex is None:
        raise HTTPException(404, "Ejercicio no encontrado")
    pos = (db.scalar(select(func.max(ExerciseLog.position)).where(ExerciseLog.workout_log_id == log.id)) or 0) + 1
    el = _add_exercise(db, log, ex, pos)
    db.flush()
    return el


def start_free_workout(db: Session, member: Member, name: str | None, exercise_ids: list[uuid.UUID]) -> WorkoutLog:
    """Entrenamiento libre: sin rutina ni mesociclo, pero con historial de series y marcas personales."""
    open_log = db.scalar(select(WorkoutLog).where(WorkoutLog.member_id == member.id, WorkoutLog.status == "in_progress"))
    if open_log is not None:
        if open_log.source == "free":
            return open_log  # idempotente: continuar el entrenamiento libre abierto
        raise HTTPException(409, f"Ya tienes una sesión en curso («{open_log.session_name}»). Termínala o abandónala antes.")
    log = WorkoutLog(gym_id=member.gym_id, member_id=member.id, plan_id=None, session_id=None,
                     session_name=(name or FREE_WORKOUT_NAME).strip(), source="free")
    db.add(log)
    db.flush()
    for ex_id in dict.fromkeys(exercise_ids):  # sin duplicados, conservando el orden
        add_free_exercise(db, log, ex_id)
    return log


# ------------------------------------------------------------------ series y marcas
def _best(db: Session, member_id, exercise_id) -> dict[str, float]:
    rows = db.execute(select(PersonalRecord.kind, func.max(PersonalRecord.value))
                      .where(PersonalRecord.member_id == member_id, PersonalRecord.exercise_id == exercise_id)
                      .group_by(PersonalRecord.kind)).all()
    return {k: float(v) for k, v in rows}


def register_records(db: Session, member_id, exercise_id, gym_id, s: SetLog) -> list[str]:
    """Añade las marcas personales que bate la serie (las de calentamiento no cuentan)."""
    if s.is_warmup:
        return []
    best = _best(db, member_id, exercise_id)
    beaten: list[str] = []
    for kind, value in pg.set_records(float(s.weight_kg), s.reps).items():
        if value > best.get(kind, 0.0):
            db.add(PersonalRecord(gym_id=gym_id, member_id=member_id, exercise_id=exercise_id, kind=kind, value=value,
                                  reps=s.reps, weight_kg=s.weight_kg, set_id=s.id))
            beaten.append(kind)
    return beaten


def set_out(s: SetLog, records: list[str] | None = None, hint: LoadHint | None = None) -> SetOut:
    return SetOut(id=s.id, set_number=s.set_number, reps=s.reps, weight_kg=float(s.weight_kg), rir=s.rir, rpe=_f(s.rpe),
                  is_warmup=s.is_warmup, completed_at=s.completed_at, new_records=records or [], next_load_hint=hint)


def load_hint(db: Session, el: ExerciseLog, s: SetLog) -> LoadHint | None:
    """Si esta serie llega al tope del rango de repeticiones con margen de esfuerzo, sugiere subir la carga en la
    siguiente (regla de `progression.evaluate_set`). Solo es una pista: no cambia nada guardado."""
    ex = db.get(Exercise, el.exercise_id)
    rec = pg.evaluate_set(pg.SetRecord(s.reps, float(s.weight_kg), s.rir, _f(s.rpe), s.is_warmup),
                          pg.Prescription(el.target_sets, el.reps_min, el.reps_max, el.rir_target), _context(ex))
    if rec is None or rec.to_kg is None or rec.from_kg is None:
        return None
    return LoadHint(from_kg=rec.from_kg, to_kg=rec.to_kg, reps_min=el.reps_min, reps_max=el.reps_max, message=rec.message)


# ------------------------------------------------------------------ historial
def history_for(db: Session, member_id, exercise_id, before_log: uuid.UUID | None = None,
                limit: int = HISTORY_WINDOW) -> list[tuple[date, WorkoutLog, list[SetLog], ExerciseLog]]:
    """Sesiones COMPLETADAS anteriores del ejercicio, de la más antigua a la más reciente."""
    q = (select(WorkoutLog, ExerciseLog).join(ExerciseLog, ExerciseLog.workout_log_id == WorkoutLog.id)
         .where(WorkoutLog.member_id == member_id, WorkoutLog.status == "completed", ExerciseLog.exercise_id == exercise_id))
    if before_log:
        q = q.where(WorkoutLog.id != before_log)
    rows = db.execute(q.order_by(WorkoutLog.finished_at.desc()).limit(limit)).all()
    out = []
    for wl, el in reversed(rows):
        sets = list(db.scalars(select(SetLog).where(SetLog.exercise_log_id == el.id).order_by(SetLog.set_number)))
        out.append(((wl.finished_at or wl.started_at).date(), wl, sets, el))
    return out


def last_performance(db: Session, member_id, exercise_id, before_log: uuid.UUID | None = None) -> tuple[date, list[SetLog]] | None:
    """Lo último que hizo el socio en este ejercicio (series de trabajo), para recordarle peso y repeticiones.

    A diferencia del historial para progresión (`history_for`, solo sesiones completadas), aquí cuenta también una sesión
    abandonada o dejada sin cerrar: si registró series y no pulsó «Terminar», la próxima vez debe acordarse igualmente."""
    q = (select(WorkoutLog, ExerciseLog).join(ExerciseLog, ExerciseLog.workout_log_id == WorkoutLog.id)
         .where(WorkoutLog.member_id == member_id, ExerciseLog.exercise_id == exercise_id))
    if before_log:
        q = q.where(WorkoutLog.id != before_log)
    for wl, el in db.execute(q.order_by(WorkoutLog.started_at.desc()).limit(10)).all():
        sets = [s for s in db.scalars(select(SetLog).where(SetLog.exercise_log_id == el.id).order_by(SetLog.set_number))
                if not s.is_warmup]
        if sets:
            return (wl.finished_at or wl.started_at).date(), sets
    return None


def _suggestion(db: Session, member_id, exercise_id, last_top: float | None, last_on: date | None) -> tuple[float | None, str | None]:
    """Carga sugerida para hoy: la última usada, salvo que se haya ACEPTADO una recomendación posterior."""
    rec = db.scalar(select(Recommendation).where(
        Recommendation.member_id == member_id, Recommendation.exercise_id == exercise_id, Recommendation.status == "applied",
        Recommendation.kind.in_(("increase_load", "decrease_load", "deload"))).order_by(Recommendation.resolved_at.desc()).limit(1))
    if rec and rec.details.get("to_kg") is not None and (last_on is None or rec.resolved_at.date() >= last_on):
        return float(rec.details["to_kg"]), f"Recomendación aceptada: {rec.message}"
    return last_top, None


def exercise_log_out(db: Session, log: WorkoutLog, el: ExerciseLog, ops: OperationalEquipment | None = None) -> ExerciseLogOut:
    ex = db.get(Exercise, el.exercise_id)
    sets = list(db.scalars(select(SetLog).where(SetLog.exercise_log_id == el.id).order_by(SetLog.set_number)))
    perf = last_performance(db, log.member_id, el.exercise_id, before_log=log.id)
    last = None
    last_top = None
    if perf:
        on, past = perf
        last = LastSession(on=on, sets=[PastSet(reps=s.reps, weight_kg=float(s.weight_kg), rir=s.rir) for s in past])
        last_top = max((float(s.weight_kg) for s in past), default=None)
    sug, note = _suggestion(db, log.member_id, el.exercise_id, last_top, perf[0] if perf else None)
    planned = db.get(WorkoutExercise, el.workout_exercise_id) if el.workout_exercise_id else None
    return ExerciseLogOut(
        id=el.id, exercise_id=el.exercise_id, exercise_name=ex.name, primary_muscle=ex.primary_muscle,
        substituted_for_exercise_id=el.substituted_for_exercise_id, position=el.position, target_sets=el.target_sets,
        reps_min=el.reps_min, reps_max=el.reps_max, rest_seconds=el.rest_seconds, rir_target=el.rir_target,
        sets=[set_out(s) for s in sets], last_session=last, best=_best(db, log.member_id, el.exercise_id),
        suggested_weight_kg=sug, suggestion_note=note,
        role=planned.role if planned else None, justification=prettify(planned.justification) if planned and planned.justification else None,
        equipment_issue=[t for t in ex.equipment if ops and t in ops.blocked])


def rec_out(db: Session, r: Recommendation) -> RecommendationOut:
    name = db.get(Exercise, r.exercise_id).name if r.exercise_id else None
    return RecommendationOut(id=r.id, member_id=r.member_id, exercise_id=r.exercise_id, exercise_name=name, kind=r.kind,
                             message=r.message, reasons=r.reasons, confidence=r.confidence, details=r.details,
                             status=r.status, created_at=r.created_at)


def workout_out(db: Session, log: WorkoutLog, recs: list[Recommendation] | None = None, new_records: list[str] | None = None) -> WorkoutLogOut:
    els = list(db.scalars(select(ExerciseLog).where(ExerciseLog.workout_log_id == log.id).order_by(ExerciseLog.position)))
    ops = operational_equipment(db, log.gym_id) if log.status == "in_progress" else None
    work = list(db.scalars(select(SetLog).join(ExerciseLog, ExerciseLog.id == SetLog.exercise_log_id)
                           .where(ExerciseLog.workout_log_id == log.id, SetLog.is_warmup.is_(False))))
    duration = int((log.finished_at - log.started_at).total_seconds()) if log.finished_at else None
    warmup, cardio = session_conditioning(db, log.session_id) if log.session_id else ([], None)
    return WorkoutLogOut(
        warmup=warmup, cardio=cardio,
        id=log.id, member_id=log.member_id, session_id=log.session_id, session_name=log.session_name, status=log.status,
        started_at=log.started_at, finished_at=log.finished_at, feeling=log.feeling, notes=log.notes,
        exercises=[exercise_log_out(db, log, el, ops) for el in els],
        recommendations=[rec_out(db, r) for r in recs or []], new_records=new_records or [],
        source=log.source, working_sets=len(work), volume_kg=round(sum(float(s.weight_kg) * s.reps for s in work), 1),
        duration_seconds=duration)


# ------------------------------------------------------------------ fin de sesión -> progresión
def _context(ex: Exercise) -> pg.ExerciseContext:
    return pg.ExerciseContext(
        load_step_kg=2.0 if "dumbbell" in ex.equipment else 2.5,
        bodyweight=list(ex.equipment) == ["bodyweight"], lower_body=ex.primary_muscle in LOWER_BODY)


def _perf(on: date, sets: list[SetLog], feeling: int | None) -> pg.SessionPerformance:
    return pg.SessionPerformance(on, tuple(pg.SetRecord(s.reps, float(s.weight_kg), s.rir, _f(s.rpe), s.is_warmup) for s in sets), feeling)


def _store(db: Session, log: WorkoutLog, exercise_id, rec: pg.Recommendation) -> Recommendation:
    db.execute(update(Recommendation).where(
        Recommendation.member_id == log.member_id, Recommendation.status == "pending",
        Recommendation.exercise_id.is_(None) if exercise_id is None else Recommendation.exercise_id == exercise_id,
    ).values(status="superseded"))
    row = Recommendation(
        gym_id=log.gym_id, member_id=log.member_id, exercise_id=exercise_id, workout_log_id=log.id, kind=rec.kind,
        message=rec.message, reasons=rec.reasons, confidence=rec.confidence,
        details={"from_kg": rec.from_kg, "to_kg": rec.to_kg, "target_reps": list(rec.target_reps) if rec.target_reps else None,
                 "set_delta": rec.set_delta, "engine": rec.version})
    db.add(row)
    db.flush()
    return row


def finish_workout(db: Session, log: WorkoutLog, feeling: int | None, notes: str | None) -> tuple[list[Recommendation], list[str]]:
    els = list(db.scalars(select(ExerciseLog).where(ExerciseLog.workout_log_id == log.id).order_by(ExerciseLog.position)))
    logged = {el.id: list(db.scalars(select(SetLog).where(SetLog.exercise_log_id == el.id).order_by(SetLog.set_number))) for el in els}
    if not any(not s.is_warmup for sets in logged.values() for s in sets):
        raise HTTPException(422, "Registra al menos una serie de trabajo, o abandona la sesión")
    log.status, log.finished_at, log.feeling, log.notes = "completed", datetime.now(UTC), feeling, notes
    db.flush()
    recs: list[Recommendation] = []
    goal = db.scalar(select(SportProfile.goal).where(SportProfile.member_id == log.member_id)) or "hypertrophy"
    for el in els:
        working = [s for s in logged[el.id] if not s.is_warmup]
        if not working:
            continue
        ex = db.get(Exercise, el.exercise_id)
        history = [_perf(on, sets, wl.feeling) for on, wl, sets, _ in history_for(db, log.member_id, el.exercise_id)]
        presc = pg.Prescription(sets=el.target_sets, reps_min=el.reps_min, reps_max=el.reps_max, rir_target=el.rir_target)
        rec = pg.evaluate_exercise(history, presc, goal, _context(ex))
        if rec.kind != "insufficient_data":
            recs.append(_store(db, log, el.exercise_id, rec))
    # adherencia: sesiones completadas en las últimas 2 semanas frente a las previstas
    plan = db.get(WorkoutPlan, log.plan_id) if log.plan_id else None
    if plan:
        planned = db.scalar(select(func.count(WorkoutSession.id)).where(WorkoutSession.plan_id == plan.id)) or 0
        since = datetime.now(UTC) - timedelta(days=14)
        days = [d.date() for d in db.scalars(select(WorkoutLog.finished_at).where(
            WorkoutLog.member_id == log.member_id, WorkoutLog.status == "completed", WorkoutLog.finished_at >= since))]
        age = (datetime.now(UTC) - plan.created_at).days
        if age >= 14:  # no juzgar la adherencia de una rutina recién creada
            r = pg.evaluate_adherence(planned, days, date.today())
            if r:
                recs.append(_store(db, log, None, r))
    return recs, records_in_log(db, log)


def records_in_log(db: Session, log: WorkoutLog) -> list[str]:
    """Marcas personales batidas durante esta sesión, como «Ejercicio · tipo»."""
    rows = db.execute(
        select(Exercise.name, PersonalRecord.kind).join(PersonalRecord, PersonalRecord.exercise_id == Exercise.id)
        .join(SetLog, SetLog.id == PersonalRecord.set_id).join(ExerciseLog, ExerciseLog.id == SetLog.exercise_log_id)
        .where(ExerciseLog.workout_log_id == log.id).order_by(Exercise.name)).all()
    label = {"max_weight": "peso máximo", "est_1rm": "1RM estimado", "max_reps": "repeticiones máximas"}
    return sorted({f"{n} · {label[k]}" for n, k in rows})
