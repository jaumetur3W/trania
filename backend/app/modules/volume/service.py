from datetime import UTC, date, datetime, time, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session
from trania_engines import analytics as an
from trania_engines.catalog import MUSCLES
from trania_engines.periodization import volume_factor_for_week

from app.models import Exercise, ExerciseLog, Member, SetLog, WorkoutLog, WorkoutPlan
from app.modules.volume.schemas import MuscleVolumeOut, WeeklyVolumeOut

MESOCYCLE_WEEKS = 5


def monday_of(d: date) -> date:
    return d - timedelta(days=d.weekday())


def weekly_volume(db: Session, member: Member, week_of: date | None = None) -> WeeklyVolumeOut:
    """Volumen efectivo de la semana (series reales) frente al planificado por la semana del mesociclo."""
    start = monday_of(week_of or datetime.now(UTC).date())
    lo = datetime.combine(start, time.min, tzinfo=UTC)
    hi = lo + timedelta(days=7)

    # Solo series del propio socio y de su gimnasio (aislamiento multi-tenant)
    rows = db.execute(
        select(SetLog.reps, SetLog.rir, SetLog.is_warmup, Exercise.primary_muscle, Exercise.secondary_muscles)
        .join(ExerciseLog, ExerciseLog.id == SetLog.exercise_log_id)
        .join(WorkoutLog, WorkoutLog.id == ExerciseLog.workout_log_id)
        .join(Exercise, Exercise.id == ExerciseLog.exercise_id)
        .where(WorkoutLog.member_id == member.id, WorkoutLog.gym_id == member.gym_id, SetLog.gym_id == member.gym_id,
               SetLog.completed_at >= lo, SetLog.completed_at < hi)
    ).all()
    effective = an.effective_weekly_volume(
        an.PerformedSet(r.primary_muscle, tuple(r.secondary_muscles), r.reps, r.rir, r.is_warmup) for r in rows)

    plan = db.scalar(select(WorkoutPlan).where(WorkoutPlan.member_id == member.id, WorkoutPlan.gym_id == member.gym_id,
                                               WorkoutPlan.status == "active"))
    planned: dict[str, float] = {}
    factor, meso_week = 1.0, None
    if plan is not None:
        weeks_in = (start - monday_of(plan.created_at.date())).days // 7
        if weeks_in >= 0:  # la rutina ya existía esa semana; el mesociclo se repite cada 5 semanas
            meso_week = weeks_in % MESOCYCLE_WEEKS + 1
            factor = volume_factor_for_week(meso_week, MESOCYCLE_WEEKS)
            planned = an.planned_for_week({m: float(v) for m, v in (plan.weekly_sets or {}).items()}, factor)

    muscles = an.volume_vs_plan(effective, planned)
    return WeeklyVolumeOut(
        member_id=member.id, week_start=start, week_end=start + timedelta(days=6),
        plan_name=plan.name if plan else None, mesocycle_week=meso_week, volume_factor=factor,
        muscles=[MuscleVolumeOut(muscle=m.muscle, label=MUSCLES.get(m.muscle, m.muscle), effective_sets=m.effective_sets,
                                 planned_sets=m.planned_sets, ratio=m.ratio, band=m.band) for m in muscles],
        total_effective_sets=round(sum(effective.values()), 1), total_planned_sets=round(sum(planned.values()), 1),
        engine_version=an.VERSION)
