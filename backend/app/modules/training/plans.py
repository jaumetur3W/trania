import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select

from app.core import audit
from app.core.deps import CurrentUser, DbSession, can_access_gym, has_permission, require
from app.core.permissions import Permission
from app.core.plans_guard import ensure_plan_feature
from app.core.tenancy import member_of
from app.models import SportProfile, User, WorkoutPlan, WorkoutSession
from app.modules.members.router import _visible as visible_member
from app.modules.training.schemas import (
    GenerateIn,
    PlanOut,
    PlanSummary,
    ReorderIn,
    ScheduleIn,
    SessionEditIn,
)
from app.modules.training.service import edit_session, generate_for_member, plan_out

router = APIRouter(tags=["workout-plans"])


def _profile_or_409(db, member) -> SportProfile:
    prof = db.scalar(select(SportProfile).where(SportProfile.member_id == member.id))
    if prof is None:
        raise HTTPException(409, "Antes de generar una rutina hay que completar el perfil deportivo")
    return prof


def _generate(db, member, actor: User, body: GenerateIn | None) -> PlanOut:
    ensure_plan_feature(db, member.gym_id, "intelligence")
    plan = generate_for_member(db, member, _profile_or_409(db, member), actor.id, body.name if body else None)
    audit.record(db, action="workout.generate", entity_type="workout_plan", entity_id=plan.id, actor_user_id=actor.id,
                 gym_id=member.gym_id, details={"version": plan.generator_version, "member_id": str(member.id)})
    db.commit()
    return plan_out(db, plan)


@router.post("/members/{member_id}/workout-plans/generate", response_model=PlanOut, status_code=201)
def generate(member_id: uuid.UUID, db: DbSession, body: GenerateIn | None = None,
             actor: User = Depends(require(Permission.WORKOUTS_GENERATE))) -> PlanOut:
    """Genera una rutina con el motor de reglas a partir del perfil deportivo. Archiva la rutina activa anterior."""
    return _generate(db, visible_member(db, actor, member_id), actor, body)


@router.get("/members/{member_id}/workout-plans", response_model=list[PlanSummary])
def list_plans(member_id: uuid.UUID, db: DbSession, actor: User = Depends(require(Permission.WORKOUTS_READ))) -> list[WorkoutPlan]:
    m = visible_member(db, actor, member_id)
    return list(db.scalars(select(WorkoutPlan).where(WorkoutPlan.member_id == m.id).order_by(WorkoutPlan.created_at.desc())))


def _plan_for(db, actor: User, plan_id: uuid.UUID) -> WorkoutPlan:
    """Personal con WORKOUTS_READ: solo rutinas de socios de su alcance (un TRAINER, sus clientes).
    Socio con WORKOUTS_SELF: solo las suyas. Cualquier otro caso: 404 (no se revela la existencia)."""
    plan = db.get(WorkoutPlan, plan_id)
    if plan is None or not can_access_gym(actor, plan.gym_id):
        raise HTTPException(404, "Rutina no encontrada")
    if has_permission(actor, Permission.WORKOUTS_READ):
        visible_member(db, actor, plan.member_id)
    elif has_permission(actor, Permission.WORKOUTS_SELF):
        mine = member_of(db, actor)
        if mine is None or mine.id != plan.member_id:
            raise HTTPException(404, "Rutina no encontrada")
    else:
        raise HTTPException(403, "Permiso insuficiente")
    return plan


@router.get("/workout-plans/{plan_id}", response_model=PlanOut)
def get_plan(plan_id: uuid.UUID, db: DbSession, actor: CurrentUser) -> PlanOut:
    return plan_out(db, _plan_for(db, actor, plan_id))


@router.put("/workout-plans/{plan_id}/schedule", response_model=PlanOut)
def set_schedule(plan_id: uuid.UUID, body: ScheduleIn, db: DbSession, actor: CurrentUser) -> PlanOut:
    """Enlaza cada sesión de la rutina con un día de la semana (0 = lunes … 6 = domingo; null = sin día fijo).
    Lo puede hacer el socio con su propia rutina o el personal que genera rutinas."""
    plan = _plan_for(db, actor, plan_id)
    if not (has_permission(actor, Permission.WORKOUTS_GENERATE) or has_permission(actor, Permission.WORKOUTS_SELF)):
        raise HTTPException(403, "Permiso insuficiente")
    rows = {s.id: s for s in db.scalars(select(WorkoutSession).where(WorkoutSession.plan_id == plan.id))}
    ids = [s.id for s in body.sessions]
    if len(set(ids)) != len(ids) or not set(ids) <= rows.keys():
        raise HTTPException(422, "Alguna sesión no pertenece a esta rutina")
    days = [s.weekday for s in body.sessions if s.weekday is not None]
    if len(days) != len(set(days)):
        raise HTTPException(422, "Dos sesiones no pueden ir el mismo día de la semana")
    for item in body.sessions:
        rows[item.id].weekday = item.weekday
    audit.record(db, action="workout.schedule", entity_type="workout_plan", entity_id=plan.id, actor_user_id=actor.id,
                 gym_id=plan.gym_id)
    db.commit()
    return plan_out(db, plan)


# OJO: «/sessions/order» (ruta fija) debe ir ANTES de «/sessions/{session_id}»; si no, FastAPI toma «order» por un id de sesión (422).
@router.put("/workout-plans/{plan_id}/sessions/order", response_model=PlanOut)
def reorder_sessions(plan_id: uuid.UUID, body: ReorderIn, db: DbSession, actor: CurrentUser) -> PlanOut:
    """Reordena los días de una rutina activa. El socio la suya; el personal con permiso de generar, la de sus clientes.

    Cambia `day_index` (y con él la etiqueta «Día n» y qué sesión toca después); no toca ejercicios ni series."""
    plan = _plan_for(db, actor, plan_id)
    if not (has_permission(actor, Permission.WORKOUTS_GENERATE) or has_permission(actor, Permission.WORKOUTS_SELF)):
        raise HTTPException(403, "Permiso insuficiente")
    if plan.status != "active":
        raise HTTPException(409, "Solo se puede reordenar una rutina activa")
    sessions = {s.id: s for s in db.scalars(select(WorkoutSession).where(WorkoutSession.plan_id == plan.id))}
    if len(body.session_ids) != len(set(body.session_ids)) or set(body.session_ids) != set(sessions):
        raise HTTPException(422, "Indica todos los días de la rutina exactamente una vez")
    for i, sid in enumerate(body.session_ids, start=1):
        sessions[sid].day_index = i
    audit.record(db, action="workout.reorder", entity_type="workout_plan", entity_id=plan.id, actor_user_id=actor.id, gym_id=plan.gym_id)
    db.commit()
    return plan_out(db, plan)


@router.put("/workout-plans/{plan_id}/sessions/{session_id}", response_model=PlanOut)
def edit_plan_session(plan_id: uuid.UUID, session_id: uuid.UUID, body: SessionEditIn, db: DbSession, actor: CurrentUser) -> PlanOut:
    """Edita una sesión de la rutina activa: ejercicios (añadir, quitar, reordenar), series, repeticiones y día de la semana.
    Lo puede hacer el socio con su propia rutina o el personal que genera rutinas."""
    plan = _plan_for(db, actor, plan_id)
    if not (has_permission(actor, Permission.WORKOUTS_GENERATE) or has_permission(actor, Permission.WORKOUTS_SELF)):
        raise HTTPException(403, "Permiso insuficiente")
    if plan.status != "active":
        raise HTTPException(409, "Solo se puede editar la rutina activa")
    session = db.get(WorkoutSession, session_id)
    if session is None or session.plan_id != plan.id:
        raise HTTPException(404, "Sesión no encontrada")
    edit_session(db, plan, session, body)
    audit.record(db, action="workout.edit_session", entity_type="workout_plan", entity_id=plan.id, actor_user_id=actor.id,
                 gym_id=plan.gym_id, details={"session_id": str(session.id)})
    db.commit()
    return plan_out(db, plan)


@router.get("/workout-plans/{plan_id}/mesocycle")
def get_mesocycle(plan_id: uuid.UUID, db: DbSession, actor: CurrentUser, weeks: int = 5) -> dict:
    """Genera un mesociclo estructurado (introducción, sobrecarga, intensificación y descarga) para la rutina."""
    from dataclasses import asdict

    from trania_engines.catalog import GeneratedPlan, PlannedExercise, PlannedSession
    from trania_engines.periodization import generate_mesocycle

    from app.models import Exercise, WorkoutExercise, WorkoutSession

    plan = _plan_for(db, actor, plan_id)
    ensure_plan_feature(db, plan.gym_id, "intelligence")

    sessions = list(db.scalars(
        select(WorkoutSession)
        .where(WorkoutSession.plan_id == plan.id)
        .order_by(WorkoutSession.day_index)
    ))

    planned_sessions = []
    for s in sessions:
        we_rows = list(db.scalars(
            select(WorkoutExercise)
            .where(WorkoutExercise.session_id == s.id)
            .order_by(WorkoutExercise.position)
        ))
        exercises_list = []
        for we in we_rows:
            ex_model = db.get(Exercise, we.exercise_id)
            exercises_list.append(PlannedExercise(
                exercise_id=ex_model.name if ex_model else str(we.exercise_id),
                sets=we.sets,
                reps_min=we.reps_min,
                reps_max=we.reps_max,
                rest_seconds=we.rest_seconds,
                rir=we.rir_target,
                role=we.role,
                justification=we.justification or "",
            ))
        planned_sessions.append(PlannedSession(
            name=s.name,
            focus=s.focus,
            exercises=exercises_list,
            est_minutes=s.est_minutes,
        ))

    base_plan = GeneratedPlan(
        version=plan.generator_version,
        sessions=planned_sessions,
        rationale=[],
        warnings=[],
        weekly_sets={},
    )
    meso = generate_mesocycle(base_plan, total_weeks=weeks, goal=plan.goal)
    return asdict(meso)


@router.post("/workout-plans/{plan_id}/archive", response_model=PlanSummary)
def archive(plan_id: uuid.UUID, db: DbSession, actor: User = Depends(require(Permission.WORKOUTS_GENERATE))) -> WorkoutPlan:
    plan = _plan_for(db, actor, plan_id)
    plan.status = "archived"
    audit.record(db, action="workout.archive", entity_type="workout_plan", entity_id=plan.id, actor_user_id=actor.id, gym_id=plan.gym_id)
    db.commit()
    return plan


@router.get("/me/workout-plans", response_model=list[PlanSummary], tags=["me"])
def my_plans(db: DbSession, user: User = Depends(require(Permission.WORKOUTS_SELF))) -> list[WorkoutPlan]:
    m = member_of(db, user)
    if m is None:
        return []
    return list(db.scalars(select(WorkoutPlan).where(WorkoutPlan.member_id == m.id).order_by(WorkoutPlan.created_at.desc())))


@router.post("/me/workout-plans/generate", response_model=PlanOut, status_code=201, tags=["me"])
def generate_mine(db: DbSession, body: GenerateIn | None = None, user: User = Depends(require(Permission.WORKOUTS_SELF))) -> PlanOut:
    m = member_of(db, user)
    if m is None or m.status != "active":
        raise HTTPException(403, "Tu cuenta no está vinculada a un socio activo")
    return _generate(db, m, user, body)
