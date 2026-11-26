import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, select
from trania_engines import progression as pg
from trania_engines.notes import effective_limitations

from app.core import audit
from app.core.deps import CurrentUser, DbSession, can_access_gym, has_permission, require
from app.core.permissions import Permission
from app.core.tenancy import member_of
from app.models import (
    Exercise,
    ExerciseLog,
    Member,
    PersonalRecord,
    Recommendation,
    SetLog,
    SportProfile,
    User,
    WorkoutLog,
)
from app.modules.members.router import _visible as visible_member
from app.modules.tracking import service as svc
from app.modules.tracking.schemas import (
    AddExerciseIn,
    FinishIn,
    ProgressPoint,
    RecommendationOut,
    RecordOut,
    SetIn,
    SetOut,
    SetUpdate,
    StartFreeIn,
    StartIn,
    SubstituteIn,
    WorkoutLogOut,
    WorkoutLogSummary,
)
from app.modules.training.service import visible_exercises

router = APIRouter(tags=["tracking"])
SELF = Depends(require(Permission.WORKOUTS_SELF))


def _me(db, user: User) -> Member:
    m = member_of(db, user)
    if m is None or m.status != "active":
        raise HTTPException(403, "Tu cuenta no está vinculada a un socio activo")
    return m


def _own_log(db, user: User, log_id: uuid.UUID, open_only: bool = False) -> WorkoutLog:
    m = _me(db, user)
    log = db.get(WorkoutLog, log_id)
    if log is None or log.member_id != m.id:
        raise HTTPException(404, "Sesión no encontrada")
    if open_only and log.status != "in_progress":
        raise HTTPException(409, "La sesión ya está cerrada")
    return log


def _own_exercise_log(db, log: WorkoutLog, el_id: uuid.UUID) -> ExerciseLog:
    el = db.get(ExerciseLog, el_id)
    if el is None or el.workout_log_id != log.id:
        raise HTTPException(404, "Ejercicio no encontrado en la sesión")
    return el


# ------------------------------------------------------------------ ejecución (socio)
@router.post("/me/workouts/start", response_model=WorkoutLogOut, status_code=201, tags=["me"])
def start(body: StartIn, db: DbSession, user: User = SELF) -> WorkoutLogOut:
    log = svc.start_workout(db, _me(db, user), body.session_id)
    audit.record(db, action="workout_log.start", entity_type="workout_log", entity_id=log.id, actor_user_id=user.id, gym_id=log.gym_id)
    db.commit()
    return svc.workout_out(db, log)


@router.post("/me/workouts/start-free", response_model=WorkoutLogOut, status_code=201, tags=["me"])
def start_free(body: StartFreeIn, db: DbSession, user: User = SELF) -> WorkoutLogOut:
    """Entrenamiento libre (ad-hoc): sin rutina ni mesociclo, guarda series y marcas personales igual que una sesión pautada."""
    log = svc.start_free_workout(db, _me(db, user), body.name, body.exercise_ids)
    audit.record(db, action="workout_log.start_free", entity_type="workout_log", entity_id=log.id, actor_user_id=user.id, gym_id=log.gym_id)
    db.commit()
    return svc.workout_out(db, log)


@router.post("/me/workouts/{log_id}/exercises", response_model=WorkoutLogOut, status_code=201, tags=["me"])
def add_exercise(log_id: uuid.UUID, body: AddExerciseIn, db: DbSession, user: User = SELF) -> WorkoutLogOut:
    """Añade un ejercicio del catálogo a un entrenamiento libre en curso."""
    log = _own_log(db, user, log_id, open_only=True)
    svc.add_free_exercise(db, log, body.exercise_id)
    db.commit()
    return svc.workout_out(db, log)


@router.delete("/me/workouts/{log_id}/exercises/{el_id}", response_model=WorkoutLogOut, tags=["me"])
def remove_exercise(log_id: uuid.UUID, el_id: uuid.UUID, db: DbSession, user: User = SELF) -> WorkoutLogOut:
    """Quita un ejercicio (sin series registradas) de un entrenamiento libre."""
    log = _own_log(db, user, log_id, open_only=True)
    if log.source != "free":
        raise HTTPException(409, "Solo se pueden quitar ejercicios de un entrenamiento libre")
    el = _own_exercise_log(db, log, el_id)
    if db.scalar(select(func.count(SetLog.id)).where(SetLog.exercise_log_id == el.id)):
        raise HTTPException(409, "Ya has registrado series de este ejercicio")
    db.delete(el)
    db.commit()
    return svc.workout_out(db, log)


@router.get("/me/workouts", response_model=list[WorkoutLogSummary], tags=["me"])
def my_history(db: DbSession, user: User = SELF, limit: int = Query(30, ge=1, le=100)) -> list[WorkoutLogSummary]:
    return _history(db, _me(db, user).id, limit)


def _history(db, member_id, limit) -> list[WorkoutLogSummary]:
    logs = list(db.scalars(select(WorkoutLog).where(WorkoutLog.member_id == member_id)
                           .order_by(WorkoutLog.started_at.desc()).limit(limit)))
    out = []
    for log in logs:
        sets = list(db.scalars(select(SetLog).join(ExerciseLog, ExerciseLog.id == SetLog.exercise_log_id)
                               .where(ExerciseLog.workout_log_id == log.id, SetLog.is_warmup.is_(False))))
        out.append(WorkoutLogSummary(
            id=log.id, session_id=log.session_id, session_name=log.session_name, status=log.status, started_at=log.started_at,
            finished_at=log.finished_at, feeling=log.feeling, working_sets=len(sets), volume_kg=round(sum(float(s.weight_kg) * s.reps for s in sets), 1)))
    return out


@router.get("/me/workouts/current", response_model=WorkoutLogOut | None, tags=["me"])
def current(db: DbSession, user: User = SELF) -> WorkoutLogOut | None:
    log = db.scalar(select(WorkoutLog).where(WorkoutLog.member_id == _me(db, user).id, WorkoutLog.status == "in_progress"))
    return svc.workout_out(db, log) if log else None


@router.get("/me/workouts/{log_id}", response_model=WorkoutLogOut, tags=["me"])
def my_workout(log_id: uuid.UUID, db: DbSession, user: User = SELF) -> WorkoutLogOut:
    return svc.workout_out(db, _own_log(db, user, log_id))


@router.post("/me/workouts/{log_id}/exercises/{el_id}/sets", response_model=SetOut, status_code=201, tags=["me"])
def add_set(log_id: uuid.UUID, el_id: uuid.UUID, body: SetIn, db: DbSession, user: User = SELF) -> SetOut:
    log = _own_log(db, user, log_id, open_only=True)
    el = _own_exercise_log(db, log, el_id)
    n = (db.scalar(select(func.max(SetLog.set_number)).where(SetLog.exercise_log_id == el.id)) or 0) + 1
    s = SetLog(gym_id=log.gym_id, exercise_log_id=el.id, set_number=n, **body.model_dump())
    db.add(s)
    db.flush()
    records = svc.register_records(db, log.member_id, el.exercise_id, log.gym_id, s)
    db.commit()
    db.refresh(s)
    return svc.set_out(s, records, svc.load_hint(db, el, s))


def _own_set(db, log: WorkoutLog, set_id: uuid.UUID) -> SetLog:
    s = db.get(SetLog, set_id)
    el = db.get(ExerciseLog, s.exercise_log_id) if s else None
    if s is None or el is None or el.workout_log_id != log.id:
        raise HTTPException(404, "Serie no encontrada")
    return s


@router.patch("/me/workouts/{log_id}/sets/{set_id}", response_model=SetOut, tags=["me"])
def edit_set(log_id: uuid.UUID, set_id: uuid.UUID, body: SetUpdate, db: DbSession, user: User = SELF) -> SetOut:
    """Corrige una serie mal anotada. Las marcas ya registradas no se reescriben (son un histórico)."""
    log = _own_log(db, user, log_id, open_only=True)
    s = _own_set(db, log, set_id)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(s, k, v)
    db.commit()
    db.refresh(s)
    return svc.set_out(s, hint=svc.load_hint(db, db.get(ExerciseLog, s.exercise_log_id), s))


@router.delete("/me/workouts/{log_id}/sets/{set_id}", status_code=204, tags=["me"])
def delete_set(log_id: uuid.UUID, set_id: uuid.UUID, db: DbSession, user: User = SELF) -> Response:
    log = _own_log(db, user, log_id, open_only=True)
    s = _own_set(db, log, set_id)
    db.query(PersonalRecord).filter(PersonalRecord.set_id == s.id).delete()   # una serie borrada no puede sostener una marca
    db.delete(s)
    db.commit()
    return Response(status_code=204)


@router.post("/me/workouts/{log_id}/exercises/{el_id}/substitute", response_model=WorkoutLogOut, tags=["me"])
def substitute(log_id: uuid.UUID, el_id: uuid.UUID, body: SubstituteIn, db: DbSession, user: User = SELF) -> WorkoutLogOut:
    """Sustituye un ejercicio por otro del mismo músculo, compatible con tu material y tus limitaciones."""
    log = _own_log(db, user, log_id, open_only=True)
    el = _own_exercise_log(db, log, el_id)
    if db.scalar(select(func.count(SetLog.id)).where(SetLog.exercise_log_id == el.id)):
        raise HTTPException(409, "Ya has registrado series de este ejercicio; no se puede sustituir")
    old, new = db.get(Exercise, el.exercise_id), db.get(Exercise, body.exercise_id)
    visible = {e.id for e in db.scalars(visible_exercises(log.gym_id))}
    if new is None or new.id not in visible or new.id == old.id:
        raise HTTPException(404, "Ejercicio no encontrado")
    if new.primary_muscle != old.primary_muscle:
        raise HTTPException(422, "La sustitución debe trabajar el mismo músculo principal")
    prof = db.scalar(select(SportProfile).where(SportProfile.member_id == log.member_id))
    if prof:
        if not set(new.equipment) <= (set(prof.equipment) | {"bodyweight"}):
            raise HTTPException(422, "Ese ejercicio necesita material que no tienes disponible")
        if set(new.joint_stress) & effective_limitations(prof.limitations, prof.limitations_note):
            raise HTTPException(422, "Ese ejercicio carga una zona que has indicado como limitada")
    el.substituted_for_exercise_id = el.substituted_for_exercise_id or old.id
    el.exercise_id = new.id
    audit.record(db, action="workout_log.substitute", entity_type="workout_log", entity_id=log.id, actor_user_id=user.id, gym_id=log.gym_id)
    db.commit()
    return svc.workout_out(db, log)


@router.post("/me/workouts/{log_id}/finish", response_model=WorkoutLogOut, tags=["me"])
def finish(log_id: uuid.UUID, body: FinishIn, db: DbSession, user: User = SELF) -> WorkoutLogOut:
    log = _own_log(db, user, log_id, open_only=True)
    recs, records = svc.finish_workout(db, log, body.feeling, body.notes)
    audit.record(db, action="workout_log.finish", entity_type="workout_log", entity_id=log.id, actor_user_id=user.id, gym_id=log.gym_id,
                 details={"recommendations": len(recs)})
    db.commit()
    return svc.workout_out(db, log, recs, records)


@router.post("/me/workouts/{log_id}/abandon", response_model=WorkoutLogOut, tags=["me"])
def abandon(log_id: uuid.UUID, db: DbSession, user: User = SELF) -> WorkoutLogOut:
    log = _own_log(db, user, log_id, open_only=True)
    log.status, log.finished_at = "abandoned", datetime.now(UTC)
    db.commit()
    return svc.workout_out(db, log)


# ------------------------------------------------------------------ marcas, progreso y recomendaciones
def _records(db, member_id) -> list[RecordOut]:
    best = db.execute(
        select(PersonalRecord.exercise_id, PersonalRecord.kind, func.max(PersonalRecord.value))
        .where(PersonalRecord.member_id == member_id).group_by(PersonalRecord.exercise_id, PersonalRecord.kind)).all()
    out = []
    for ex_id, kind, value in best:
        pr = db.scalar(select(PersonalRecord).where(PersonalRecord.member_id == member_id, PersonalRecord.exercise_id == ex_id,
                                                    PersonalRecord.kind == kind, PersonalRecord.value == value)
                       .order_by(PersonalRecord.achieved_at.desc()).limit(1))
        out.append(RecordOut(exercise_id=ex_id, exercise_name=db.get(Exercise, ex_id).name, kind=kind, value=float(value),
                             reps=pr.reps, weight_kg=float(pr.weight_kg), achieved_at=pr.achieved_at))
    return sorted(out, key=lambda r: (r.exercise_name, r.kind))


def _progress(db, member_id, exercise_id) -> list[ProgressPoint]:
    pts = []
    for on, _, sets, _ in svc.history_for(db, member_id, exercise_id, limit=60):
        work = [s for s in sets if not s.is_warmup]
        if not work:
            continue
        e1 = [e for s in work if (e := pg.epley_1rm(float(s.weight_kg), s.reps)) is not None]
        pts.append(ProgressPoint(on=on, top_weight_kg=max(float(s.weight_kg) for s in work), est_1rm=max(e1) if e1 else None,
                                 volume_kg=round(sum(float(s.weight_kg) * s.reps for s in work), 1), working_sets=len(work)))
    return pts


def _recs(db, member_id, status) -> list[RecommendationOut]:
    q = select(Recommendation).where(Recommendation.member_id == member_id)
    if status:
        q = q.where(Recommendation.status == status)
    return [svc.rec_out(db, r) for r in db.scalars(q.order_by(Recommendation.created_at.desc()).limit(100))]


@router.get("/me/records", response_model=list[RecordOut], tags=["me"])
def my_records(db: DbSession, user: User = SELF) -> list[RecordOut]:
    return _records(db, _me(db, user).id)


@router.get("/me/exercises/{exercise_id}/progress", response_model=list[ProgressPoint], tags=["me"])
def my_progress(exercise_id: uuid.UUID, db: DbSession, user: User = SELF) -> list[ProgressPoint]:
    return _progress(db, _me(db, user).id, exercise_id)


@router.get("/me/recommendations", response_model=list[RecommendationOut], tags=["me"])
def my_recommendations(db: DbSession, user: User = SELF, status: str | None = "pending") -> list[RecommendationOut]:
    return _recs(db, _me(db, user).id, status)


# ---- el personal (alcance: sus socios; un TRAINER, sus clientes)
@router.get("/members/{member_id}/workouts", response_model=list[WorkoutLogSummary])
def member_history(member_id: uuid.UUID, db: DbSession, actor: User = Depends(require(Permission.WORKOUTS_READ)),
                   limit: int = Query(30, ge=1, le=100)) -> list[WorkoutLogSummary]:
    return _history(db, visible_member(db, actor, member_id).id, limit)


@router.get("/members/{member_id}/records", response_model=list[RecordOut])
def member_records(member_id: uuid.UUID, db: DbSession, actor: User = Depends(require(Permission.WORKOUTS_READ))) -> list[RecordOut]:
    return _records(db, visible_member(db, actor, member_id).id)


@router.get("/members/{member_id}/recommendations", response_model=list[RecommendationOut])
def member_recommendations(member_id: uuid.UUID, db: DbSession, status: str | None = None,
                           actor: User = Depends(require(Permission.WORKOUTS_READ))) -> list[RecommendationOut]:
    return _recs(db, visible_member(db, actor, member_id).id, status)


@router.get("/members/{member_id}/exercises/{exercise_id}/progress", response_model=list[ProgressPoint])
def member_progress(member_id: uuid.UUID, exercise_id: uuid.UUID, db: DbSession,
                    actor: User = Depends(require(Permission.WORKOUTS_READ))) -> list[ProgressPoint]:
    return _progress(db, visible_member(db, actor, member_id).id, exercise_id)


def _resolve(db, actor: CurrentUser, rec_id: uuid.UUID, new_status: str) -> RecommendationOut:
    rec = db.get(Recommendation, rec_id)
    if rec is None or not can_access_gym(actor, rec.gym_id):
        raise HTTPException(404, "Recomendación no encontrada")
    if has_permission(actor, Permission.WORKOUTS_GENERATE):
        visible_member(db, actor, rec.member_id)
    elif has_permission(actor, Permission.WORKOUTS_SELF):
        mine = member_of(db, actor)
        if mine is None or mine.id != rec.member_id:
            raise HTTPException(404, "Recomendación no encontrada")
    else:
        raise HTTPException(403, "Permiso insuficiente")
    if rec.status != "pending":
        raise HTTPException(409, "Esta recomendación ya no está pendiente")
    rec.status, rec.resolved_at, rec.resolved_by = new_status, datetime.now(UTC), actor.id
    audit.record(db, action=f"recommendation.{new_status}", entity_type="recommendation", entity_id=rec.id,
                 actor_user_id=actor.id, gym_id=rec.gym_id, details={"kind": rec.kind, **{k: v for k, v in rec.details.items() if k in ("from_kg", "to_kg")}})
    db.commit()
    return svc.rec_out(db, rec)


@router.post("/recommendations/{rec_id}/apply", response_model=RecommendationOut)
def apply_rec(rec_id: uuid.UUID, db: DbSession, actor: CurrentUser) -> RecommendationOut:
    """Acepta la recomendación (queda registrada). La carga aceptada se propone en la siguiente sesión."""
    return _resolve(db, actor, rec_id, "applied")


@router.post("/recommendations/{rec_id}/dismiss", response_model=RecommendationOut)
def dismiss_rec(rec_id: uuid.UUID, db: DbSession, actor: CurrentUser) -> RecommendationOut:
    return _resolve(db, actor, rec_id, "dismissed")

