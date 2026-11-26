from sqlalchemy import select
from sqlalchemy.orm import Session
from trania_engines import progression as pg
from trania_engines.catalog import GOAL_LABELS, MUSCLE_LABELS, humanize, prettify

from app.models import Exercise, Member, SportProfile, WorkoutPlan
from app.modules.explain.schemas import (
    DecisionOut,
    ExercisePlateauAnalysisOut,
    RoutineExplanationOut,
)
from app.modules.tracking import service as svc

MIN_SESSIONS = 3


def explain_active_plan(db: Session, member: Member) -> RoutineExplanationOut | None:
    """Decisiones razonadas que el generador de rutinas registró al crear el plan activo."""
    plan = db.scalar(
        select(WorkoutPlan).where(
            WorkoutPlan.member_id == member.id,
            WorkoutPlan.gym_id == member.gym_id,
            WorkoutPlan.status == "active",
        )
    )
    if plan is None:
        return None
    decisions = [DecisionOut(code=d.get("code", ""), message=prettify(d.get("message", ""))) for d in plan.rationale]
    weekly = plan.weekly_sets or {}
    key_points = [f"Objetivo de la rutina: {GOAL_LABELS.get(plan.goal, humanize(plan.goal)).lower()}."]
    if weekly:
        top = sorted(weekly.items(), key=lambda kv: -float(kv[1]))[:3]
        key_points.append(
            "Mayor volumen semanal: " + ", ".join(f"{MUSCLE_LABELS.get(m, humanize(m)).lower()} ({float(v):g} series)" for m, v in top) + "."
        )
    key_points.append(f"Cada decisión de la lista ({len(decisions)}) la calculó el motor {plan.generator_version}.")
    return RoutineExplanationOut(
        plan_id=plan.id, routine_name=plan.name, goal=plan.goal, engine_version=plan.generator_version,
        weekly_sets=weekly, key_points=key_points, decisions=decisions, warnings=[prettify(w) for w in plan.warnings or []],
    )


def analyze_exercise(db: Session, member: Member, ex: Exercise) -> ExercisePlateauAnalysisOut:
    """Análisis de progreso/estancamiento de un ejercicio con el motor de progresión (1RM Epley)."""
    hist = svc.history_for(db, member.id, ex.id, limit=8)
    n = len(hist)
    if n < 2:
        return ExercisePlateauAnalysisOut(
            exercise_id=ex.id, exercise_name=ex.name, sessions_analyzed=n, verdict="insufficient_data",
            stalled=False,
            message=f"Aún no hay historial suficiente en {ex.name} para valorar tu progreso (se recomiendan al menos {MIN_SESSIONS} sesiones).",
            facts=[f"Sesiones completadas registradas: {n}"], estimates=[],
            reasons=["Registra más sesiones con este ejercicio para detectar tendencias."],
            confidence="low", suggestion={}, engine_version=pg.VERSION,
        )

    perfs = [svc._perf(on, sets, wl.feeling) for on, wl, sets, _ in hist]
    last_el = hist[-1][3]
    presc = pg.Prescription(sets=last_el.target_sets, reps_min=last_el.reps_min, reps_max=last_el.reps_max,
                            rir_target=last_el.rir_target)
    goal = db.scalar(select(SportProfile.goal).where(SportProfile.member_id == member.id)) or "hypertrophy"
    rec = pg.evaluate_exercise(perfs, presc, goal, svc._context(ex))

    tops = [max((float(s.weight_kg) for s in sets if not s.is_warmup), default=0.0) for _, _, sets, _ in hist]
    e1rms = []
    for _, _, sets, _ in hist:
        vals = [e for s in sets if not s.is_warmup if (e := pg.epley_1rm(float(s.weight_kg), s.reps)) is not None]
        e1rms.append(max(vals) if vals else None)

    stalled = n >= MIN_SESSIONS and tops[-1] <= tops[-2] <= tops[-3] and rec.kind in ("maintain", "deload")
    facts = [
        f"Sesiones analizadas: {n}",
        f"Carga máxima por sesión (de la más antigua a la más reciente): {', '.join(f'{t:g} kg' for t in tops)}",
    ]
    estimates = []
    known = [e for e in e1rms if e is not None]
    if known:
        estimates.append(f"1RM estimado (Epley) más reciente: {known[-1]:.1f} kg")
        if len(known) >= 2 and known[0] > 0:
            estimates.append(f"Variación del 1RM estimado en el periodo: {(known[-1] - known[0]) / known[0] * 100:+.1f} %")
    estimates.append(f"Rango de repeticiones prescrito: {presc.reps_min}-{presc.reps_max} con RIR objetivo {presc.rir_target}")

    return ExercisePlateauAnalysisOut(
        exercise_id=ex.id, exercise_name=ex.name, sessions_analyzed=n, verdict=rec.kind, stalled=stalled,
        message=rec.message, facts=facts, estimates=estimates, reasons=rec.reasons, confidence=rec.confidence,
        suggestion={"from_kg": rec.from_kg, "to_kg": rec.to_kg,
                    "target_reps": list(rec.target_reps) if rec.target_reps else None, "set_delta": rec.set_delta},
        engine_version=rec.version,
    )
