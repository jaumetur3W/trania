import uuid
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.models import (
    BodyMeasurement,
    Exercise,
    ExerciseLog,
    Member,
    PersonalRecord,
    Recommendation,
    RecoveryCheckin,
    SetLog,
    SportProfile,
    WorkoutLog,
    WorkoutPlan,
)


@dataclass
class ImmediateContext:
    """Nivel 1: Estado actual, última sesión y recuperación reciente."""
    active_routine: str | None = None
    routine_goal: str | None = None
    last_session_name: str | None = None
    last_session_date: str | None = None
    last_session_feeling: int | None = None
    last_session_exercises: list[dict[str, Any]] = field(default_factory=list)
    latest_readiness_score: int | None = None
    latest_sleep_hours: float | None = None
    latest_soreness: int | None = None


@dataclass
class SportsMemory:
    """Nivel 2: Perfil deportivo, objetivos, marcas personales y limitaciones."""
    goal: str = "general"
    experience_level: str = "intermediate"
    days_per_week: int = 3
    session_minutes: int = 60
    equipment: list[str] = field(default_factory=list)
    limitations: list[str] = field(default_factory=list)
    personal_records: list[dict[str, Any]] = field(default_factory=list)
    active_recommendations: list[dict[str, Any]] = field(default_factory=list)


@dataclass
class LongitudinalMemory:
    """Nivel 3: Tendencias de 4 a 8 semanas, volumen, adherencia y estancamientos."""
    weeks_analyzed: int = 4
    total_workouts_4w: int = 0
    adherence_pct: int = 100
    avg_feeling_4w: float | None = None
    weight_trend_kg: list[dict[str, Any]] = field(default_factory=list)
    stalled_exercises: list[str] = field(default_factory=list)


def extract_immediate_context(db: Session, member: Member) -> ImmediateContext:
    ctx = ImmediateContext()

    # Rutina activa
    active_plan = db.scalar(
        select(WorkoutPlan).where(WorkoutPlan.member_id == member.id, WorkoutPlan.status == "active").limit(1)
    )
    if active_plan:
        ctx.active_routine = active_plan.name
        ctx.routine_goal = active_plan.goal

    # Última sesión completada
    last_wl = db.scalar(
        select(WorkoutLog)
        .where(WorkoutLog.member_id == member.id, WorkoutLog.status == "completed")
        .order_by(desc(WorkoutLog.finished_at))
        .limit(1)
    )
    if last_wl:
        ctx.last_session_name = last_wl.session_name
        ctx.last_session_date = (last_wl.finished_at or last_wl.started_at).strftime("%Y-%m-%d")
        ctx.last_session_feeling = last_wl.feeling

        # Ejercicios y series de la última sesión
        els = list(db.scalars(
            select(ExerciseLog).where(ExerciseLog.workout_log_id == last_wl.id).order_by(ExerciseLog.position)
        ))
        for el in els:
            ex = db.get(Exercise, el.exercise_id)
            sets = list(db.scalars(
                select(SetLog).where(SetLog.exercise_log_id == el.id).order_by(SetLog.set_number)
            ))
            ctx.last_session_exercises.append({
                "exercise": ex.name if ex else "Ejercicio",
                "sets": [f"{s.weight_kg}kg x {s.reps} (RIR {s.rir})" for s in sets if not s.is_warmup],
            })

    # Último checkin de recuperación
    rec = db.scalar(
        select(RecoveryCheckin)
        .where(RecoveryCheckin.member_id == member.id)
        .order_by(desc(RecoveryCheckin.checkin_on))
        .limit(1)
    )
    if rec:
        ctx.latest_readiness_score = rec.score
        ctx.latest_sleep_hours = float(rec.sleep_hours) if rec.sleep_hours else None
        ctx.latest_soreness = rec.soreness

    return ctx


def extract_sports_memory(db: Session, member: Member) -> SportsMemory:
    mem = SportsMemory()

    sp = db.scalar(select(SportProfile).where(SportProfile.member_id == member.id))
    if sp:
        mem.goal = sp.goal
        mem.experience_level = sp.experience_level
        mem.days_per_week = sp.days_per_week
        mem.session_minutes = sp.session_minutes
        mem.equipment = list(sp.equipment or [])
        mem.limitations = list(sp.limitations or [])

    # Mejores marcas personales
    prs = list(db.scalars(
        select(PersonalRecord)
        .where(PersonalRecord.member_id == member.id)
        .order_by(desc(PersonalRecord.achieved_at))
        .limit(8)
    ))
    for p in prs:
        ex = db.get(Exercise, p.exercise_id)
        mem.personal_records.append({
            "exercise": ex.name if ex else "Ejercicio",
            "metric": p.kind,
            "value": float(p.value),
            "reps": p.reps,
            "weight_kg": float(p.weight_kg),
        })

    # Recomendaciones vigentes
    recs = list(db.scalars(
        select(Recommendation)
        .where(Recommendation.member_id == member.id, Recommendation.status.in_(("pending", "applied")))
        .order_by(desc(Recommendation.created_at))
        .limit(4)
    ))
    for r in recs:
        ex = db.get(Exercise, r.exercise_id) if r.exercise_id else None
        mem.active_recommendations.append({
            "exercise": ex.name if ex else "General",
            "kind": r.kind,
            "message": r.message,
            "status": r.status,
        })

    return mem


def extract_longitudinal_memory(db: Session, member: Member) -> LongitudinalMemory:
    long_mem = LongitudinalMemory()
    four_weeks_ago = datetime.now(UTC) - timedelta(days=28)

    wls = list(db.scalars(
        select(WorkoutLog)
        .where(
            WorkoutLog.member_id == member.id,
            WorkoutLog.status == "completed",
            WorkoutLog.started_at >= four_weeks_ago,
        )
    ))
    long_mem.total_workouts_4w = len(wls)
    feelings = [w.feeling for w in wls if w.feeling is not None]
    if feelings:
        long_mem.avg_feeling_4w = round(sum(feelings) / len(feelings), 1)

    # Medidas antropométricas recientes
    measures = list(db.scalars(
        select(BodyMeasurement)
        .where(BodyMeasurement.member_id == member.id)
        .order_by(desc(BodyMeasurement.measured_on))
        .limit(4)
    ))
    for m in measures:
        long_mem.weight_trend_kg.append({
            "date": m.measured_on.strftime("%Y-%m-%d"),
            "weight_kg": float(m.weight_kg) if m.weight_kg else None,
            "waist_cm": float(m.waist_cm) if m.waist_cm else None,
        })

    return long_mem
