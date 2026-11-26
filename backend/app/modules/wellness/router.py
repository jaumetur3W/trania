"""Fase 5: medidas corporales, recuperación diaria y adaptación al entrenamiento.

Son datos de salud: exigen que el socio haya aceptado el tratamiento en su perfil deportivo, se aíslan por
gimnasio (y un entrenador solo ve a sus clientes) y la auditoría registra QUÉ se hizo, nunca los valores.
Todo lo que devuelve son indicadores orientativos y sugerencias; no hay diagnóstico ni decisiones automáticas.
"""
import uuid
from datetime import UTC, date, datetime, timedelta
from statistics import mean

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import select
from trania_engines import analytics as an
from trania_engines.progression import epley_1rm

from app.core import audit
from app.core.deps import DbSession, require
from app.core.permissions import Permission
from app.core.plans_guard import ensure_plan_feature
from app.core.tenancy import member_of
from app.models import (
    BodyMeasurement,
    ExerciseLog,
    HealthSample,
    Member,
    RecoveryCheckin,
    SetLog,
    SportProfile,
    User,
    WorkoutLog,
)
from app.modules.members.router import _visible as visible_member
from app.modules.wellness.schemas import (
    AdaptationOut,
    BodySummary,
    CheckinIn,
    CheckinOut,
    MeasurementIn,
    MeasurementOut,
)

router = APIRouter(tags=["wellness"])
SELF = Depends(require(Permission.WORKOUTS_SELF))
READ = Depends(require(Permission.WORKOUTS_READ))
WRITE = Depends(require(Permission.SPORT_WRITE))
DISCLAIMER = ("Indicadores orientativos. No son un diagnóstico ni sustituyen la valoración de un profesional "
              "sanitario o de tu entrenador.")
ADAPT_WEEKS = 8


def _me(db, user: User) -> Member:
    m = member_of(db, user)
    if m is None or m.status != "active":
        raise HTTPException(403, "Tu cuenta no está vinculada a un socio activo")
    return m


def _profile(db, member: Member) -> SportProfile | None:
    return db.scalar(select(SportProfile).where(SportProfile.member_id == member.id))


def _require_consent(db, member: Member) -> SportProfile:
    ensure_plan_feature(db, member.gym_id, "wellness")
    p = _profile(db, member)
    if p is None:  # el perfil solo existe si hubo consentimiento explícito
        raise HTTPException(409, "Completa el perfil deportivo y acepta el tratamiento de datos de salud primero")
    return p


def _day(d: date | None) -> date:
    d = d or datetime.now(UTC).date()
    if d > datetime.now(UTC).date() + timedelta(days=1):  # margen por zonas horarias
        raise HTTPException(422, "La fecha no puede ser futura")
    return d


def _f(v):
    return None if v is None else float(v)


def _m_out(m: BodyMeasurement) -> MeasurementOut:
    return MeasurementOut(id=m.id, measured_on=m.measured_on, weight_kg=_f(m.weight_kg), body_fat_pct=_f(m.body_fat_pct),
                          waist_cm=_f(m.waist_cm), hip_cm=_f(m.hip_cm), neck_cm=_f(m.neck_cm), chest_cm=_f(m.chest_cm),
                          arm_cm=_f(m.arm_cm), thigh_cm=_f(m.thigh_cm), notes=m.notes)


def _c_out(c: RecoveryCheckin, base_hr: float | None = None, base_hrv: float | None = None) -> CheckinOut:
    r = an.readiness(an.CheckIn(float(c.sleep_hours), c.sleep_quality, c.soreness, c.stress, c.energy, c.resting_hr,
                                c.hrv_ms), base_hr, base_hrv)
    return CheckinOut(id=c.id, checkin_on=c.checkin_on, sleep_hours=float(c.sleep_hours), sleep_quality=c.sleep_quality,
                      soreness=c.soreness, stress=c.stress, energy=c.energy, resting_hr=c.resting_hr,
                      hrv_ms=c.hrv_ms, score=c.score, band=_band(c.score), factors=r.factors, advice=r.advice)


def _band(score: int) -> str:
    return "good" if score >= 70 else "moderate" if score >= 45 else "low"


# ------------------------------------------------------------------ medidas
def _save_measurement(db, member: Member, body: MeasurementIn, actor: User) -> MeasurementOut:
    _require_consent(db, member)
    day = _day(body.measured_on)
    data = body.model_dump(exclude={"measured_on"})
    row = db.scalar(select(BodyMeasurement).where(BodyMeasurement.member_id == member.id, BodyMeasurement.measured_on == day))
    if row is None:
        row = BodyMeasurement(gym_id=member.gym_id, member_id=member.id, measured_on=day, recorded_by_user_id=actor.id, **data)
        db.add(row)
    else:  # mismo día: se actualizan solo las medidas enviadas (las demás se conservan)
        for k, v in data.items():
            if v is not None:
                setattr(row, k, v)
        row.recorded_by_user_id = actor.id
    db.flush()
    audit.record(db, action="measurement.save", entity_type="member", entity_id=member.id, actor_user_id=actor.id,
                 gym_id=member.gym_id, details={"fields": sorted(k for k, v in data.items() if v is not None)})
    db.commit()
    return _m_out(row)


def _list_measurements(db, member: Member, limit: int) -> list[MeasurementOut]:
    ensure_plan_feature(db, member.gym_id, "wellness")
    rows = db.scalars(select(BodyMeasurement).where(BodyMeasurement.member_id == member.id)
                      .order_by(BodyMeasurement.measured_on.desc()).limit(max(1, min(limit, 500))))
    return [_m_out(r) for r in rows]


def _summary(db, member: Member) -> BodySummary:
    ensure_plan_feature(db, member.gym_id, "wellness")
    rows = list(db.scalars(select(BodyMeasurement).where(BodyMeasurement.member_id == member.id)
                           .order_by(BodyMeasurement.measured_on)))
    prof = _profile(db, member)
    height = _f(prof.height_cm) if prof else None
    latest = rows[-1] if rows else None
    weights = [(r.measured_on, float(r.weight_kg)) for r in rows if r.weight_kg is not None]
    cur_w = weights[-1][1] if weights else (_f(prof.weight_kg) if prof else None)
    recent = [(d, w) for d, w in weights if d >= (weights[-1][0] - timedelta(days=56))] if weights else []
    trend = an.trend_per_week(recent)
    change30 = None
    if len(weights) >= 2:
        ref = [w for d, w in weights if d <= weights[-1][0] - timedelta(days=30)]
        if ref:
            change30 = round(weights[-1][1] - ref[-1], 1)
    # la última medida de cada tipo (no todas se toman cada día)
    def last(attr):
        for r in reversed(rows):
            if getattr(r, attr) is not None:
                return float(getattr(r, attr))
        return None
    waist, hip, neck = last("waist_cm"), last("hip_cm"), last("neck_cm")
    return BodySummary(
        latest=_m_out(latest) if latest else None, height_cm=height, bmi=an.bmi(height, cur_w),
        waist_hip_ratio=an.waist_hip_ratio(waist, hip), waist_height_ratio=an.waist_height_ratio(waist, height),
        est_body_fat_pct=an.navy_body_fat(member.sex, height, waist, neck, hip),
        weight_change_30d=change30, weight_trend_per_week=trend.slope_per_week if trend else None,
        trend_confidence=trend.confidence if trend else None,
        goal_feedback=an.weight_goal_feedback(prof.goal if prof else None, trend, cur_w), disclaimer=DISCLAIMER)


@router.put("/me/measurements", response_model=MeasurementOut)
def my_save_measurement(body: MeasurementIn, db: DbSession, user: User = SELF) -> MeasurementOut:
    return _save_measurement(db, _me(db, user), body, user)


@router.get("/me/measurements", response_model=list[MeasurementOut])
def my_measurements(db: DbSession, limit: int = Query(120, ge=1, le=500), user: User = SELF) -> list[MeasurementOut]:
    return _list_measurements(db, _me(db, user), limit)


@router.delete("/me/measurements/{measurement_id}", status_code=204)
def my_delete_measurement(measurement_id: uuid.UUID, db: DbSession, user: User = SELF) -> Response:
    member = _me(db, user)
    ensure_plan_feature(db, member.gym_id, "wellness")
    row = db.get(BodyMeasurement, measurement_id)
    if row is None or row.member_id != member.id:
        raise HTTPException(404, "Medida no encontrada")
    db.delete(row)
    audit.record(db, action="measurement.delete", entity_type="member", entity_id=member.id, actor_user_id=user.id,
                 gym_id=member.gym_id)
    db.commit()
    return Response(status_code=204)


@router.get("/me/body-summary", response_model=BodySummary)
def my_summary(db: DbSession, user: User = SELF) -> BodySummary:
    return _summary(db, _me(db, user))


@router.get("/members/{member_id}/measurements", response_model=list[MeasurementOut])
def member_measurements(member_id: uuid.UUID, db: DbSession, limit: int = Query(120, ge=1, le=500),
                        actor: User = READ) -> list[MeasurementOut]:
    return _list_measurements(db, visible_member(db, actor, member_id), limit)


@router.put("/members/{member_id}/measurements", response_model=MeasurementOut)
def member_save_measurement(member_id: uuid.UUID, body: MeasurementIn, db: DbSession, actor: User = WRITE) -> MeasurementOut:
    return _save_measurement(db, visible_member(db, actor, member_id), body, actor)


@router.get("/members/{member_id}/body-summary", response_model=BodySummary)
def member_summary(member_id: uuid.UUID, db: DbSession, actor: User = READ) -> BodySummary:
    return _summary(db, visible_member(db, actor, member_id))


# ------------------------------------------------------------------ recuperación
def _base_hr(db, member: Member, before: date) -> float | None:
    vals = db.scalars(select(RecoveryCheckin.resting_hr).where(
        RecoveryCheckin.member_id == member.id, RecoveryCheckin.checkin_on < before,
        RecoveryCheckin.resting_hr.is_not(None)).order_by(RecoveryCheckin.checkin_on.desc()).limit(14)).all()
    return an.baseline_resting_hr(list(vals))


def _base_hrv(db, member: Member, before: date) -> float | None:
    """Base personal de HRV: lo sincronizado por el reloj los 14 días previos; si no basta, los check-ins."""
    since = before - timedelta(days=14)
    synced = db.scalars(select(HealthSample.value).where(
        HealthSample.member_id == member.id, HealthSample.kind == "hrv_ms",
        HealthSample.sampled_on >= since, HealthSample.sampled_on < before)).all()
    base = an.baseline_hrv([float(v) for v in synced])
    if base is not None:
        return base
    logged = db.scalars(select(RecoveryCheckin.hrv_ms).where(
        RecoveryCheckin.member_id == member.id, RecoveryCheckin.checkin_on < before,
        RecoveryCheckin.hrv_ms.is_not(None)).order_by(RecoveryCheckin.checkin_on.desc()).limit(14)).all()
    return an.baseline_hrv([float(v) for v in logged])


def _synced(db, member: Member, kind: str, day: date) -> int | None:
    """Valor del día importado del reloj (media si hay varios orígenes), para no pedir al socio lo que ya medimos."""
    vals = db.scalars(select(HealthSample.value).where(
        HealthSample.member_id == member.id, HealthSample.kind == kind, HealthSample.sampled_on == day)).all()
    return round(sum(float(v) for v in vals) / len(vals)) if vals else None


@router.put("/me/recovery", response_model=CheckinOut)
def my_checkin(body: CheckinIn, db: DbSession, user: User = SELF) -> CheckinOut:
    member = _me(db, user)
    _require_consent(db, member)
    day = _day(body.checkin_on)
    base = _base_hr(db, member, day)
    base_hrv = _base_hrv(db, member, day)
    data = body.model_dump(exclude={"checkin_on"})
    for kind in ("resting_hr", "hrv_ms"):  # lo medido por el reloj completa lo que el socio no indicó
        if data[kind] is None:
            data[kind] = _synced(db, member, kind, day)
    r = an.readiness(an.CheckIn(body.sleep_hours, body.sleep_quality, body.soreness, body.stress, body.energy,
                                data["resting_hr"], data["hrv_ms"]), base, base_hrv)
    row = db.scalar(select(RecoveryCheckin).where(RecoveryCheckin.member_id == member.id, RecoveryCheckin.checkin_on == day))
    if row is None:
        row = RecoveryCheckin(gym_id=member.gym_id, member_id=member.id, checkin_on=day, score=r.score, **data)
        db.add(row)
    else:
        for k, v in data.items():
            setattr(row, k, v)
        row.score = r.score
    db.flush()
    audit.record(db, action="recovery.checkin", entity_type="member", entity_id=member.id, actor_user_id=user.id,
                 gym_id=member.gym_id)
    db.commit()
    return _c_out(row, base, base_hrv)


def _checkins(db, member: Member, days: int) -> list[CheckinOut]:
    ensure_plan_feature(db, member.gym_id, "wellness")
    since = datetime.now(UTC).date() - timedelta(days=days)
    rows = db.scalars(select(RecoveryCheckin).where(RecoveryCheckin.member_id == member.id, RecoveryCheckin.checkin_on >= since)
                      .order_by(RecoveryCheckin.checkin_on.desc()))
    return [_c_out(r) for r in rows]


@router.get("/me/recovery", response_model=list[CheckinOut])
def my_recovery(db: DbSession, days: int = Query(30, ge=1, le=365), user: User = SELF) -> list[CheckinOut]:
    return _checkins(db, _me(db, user), days)


@router.get("/members/{member_id}/recovery", response_model=list[CheckinOut])
def member_recovery(member_id: uuid.UUID, db: DbSession, days: int = Query(30, ge=1, le=365),
                    actor: User = READ) -> list[CheckinOut]:
    return _checkins(db, visible_member(db, actor, member_id), days)


# ------------------------------------------------------------------ adaptación
def _monday(d: date) -> date:
    return d - timedelta(days=d.weekday())


def _adaptation(db, member: Member) -> AdaptationOut:
    ensure_plan_feature(db, member.gym_id, "wellness")
    today = datetime.now(UTC).date()
    first = _monday(today) - timedelta(weeks=ADAPT_WEEKS - 1)
    since = datetime.combine(first, datetime.min.time(), tzinfo=UTC)
    logs = db.execute(select(WorkoutLog.id, WorkoutLog.finished_at, WorkoutLog.feeling).where(
        WorkoutLog.member_id == member.id, WorkoutLog.status == "completed", WorkoutLog.finished_at >= since)).all()
    by_week: dict[date, dict] = {first + timedelta(weeks=i): {"s": 0, "vol": 0.0, "f": []} for i in range(ADAPT_WEEKS)}
    wk_of = {}
    for lid, fin, feel in logs:
        wk = _monday(fin.astimezone(UTC).date())
        if wk in by_week:
            wk_of[lid] = wk
            by_week[wk]["s"] += 1
            if feel is not None:
                by_week[wk]["f"].append(feel)
    best: dict[tuple, float] = {}  # (ejercicio, semana) -> mejor 1RM estimado
    if wk_of:
        rows = db.execute(select(ExerciseLog.workout_log_id, ExerciseLog.exercise_id, SetLog.reps, SetLog.weight_kg)
                          .join(SetLog, SetLog.exercise_log_id == ExerciseLog.id)
                          .where(ExerciseLog.workout_log_id.in_(list(wk_of)), SetLog.is_warmup.is_(False))).all()
        for lid, ex_id, reps, w in rows:
            wk, w = wk_of[lid], float(w)
            by_week[wk]["vol"] += reps * w
            e = epley_1rm(w, reps) if w > 0 else None
            if e:
                best[(ex_id, wk)] = max(best.get((ex_id, wk), 0.0), e)
    weeks = [an.WeekLoad(wk, d["s"], round(d["vol"], 1), mean(d["f"]) if d["f"] else None) for wk, d in sorted(by_week.items())]
    changes = []
    for ex_id in {k[0] for k in best}:
        series = sorted((wk, v) for (e, wk), v in best.items() if e == ex_id)
        if len(series) >= 2 and series[0][1] > 0:
            changes.append((series[-1][1] - series[0][1]) / series[0][1] * 100)
    e1rm = round(mean(changes), 1) if changes else None
    ready = db.scalars(select(RecoveryCheckin.score).where(
        RecoveryCheckin.member_id == member.id, RecoveryCheckin.checkin_on >= today - timedelta(days=14))).all()
    avg_ready = round(mean(ready), 1) if len(ready) >= 3 else None
    res = an.adaptation(weeks, e1rm, avg_ready)
    return AdaptationOut(
        status=res.status, reasons=res.reasons, suggestions=res.suggestions, confidence=res.confidence,
        weeks=[{"week_start": w.week_start.isoformat(), "sessions": w.sessions, "volume_kg": w.volume_kg,
                "avg_feeling": w.avg_feeling} for w in weeks],
        e1rm_change_pct=e1rm, avg_readiness=avg_ready, engine_version=res.version, disclaimer=DISCLAIMER)


@router.get("/me/adaptation", response_model=AdaptationOut)
def my_adaptation(db: DbSession, user: User = SELF) -> AdaptationOut:
    return _adaptation(db, _me(db, user))


@router.get("/members/{member_id}/adaptation", response_model=AdaptationOut)
def member_adaptation(member_id: uuid.UUID, db: DbSession, actor: User = READ) -> AdaptationOut:
    return _adaptation(db, visible_member(db, actor, member_id))


@router.get("/me/autoregulation")
def my_autoregulation(db: DbSession, user: User = SELF) -> dict | None:
    """Adapta la próxima sesión según el cuestionario de recuperación diario del socio."""
    from dataclasses import asdict

    from trania_engines.autoregulation import DailyWellnessInput, autoregulate_session
    from trania_engines.catalog import PlannedExercise, PlannedSession

    from app.core.tenancy import member_of
    from app.models import Exercise, WorkoutExercise, WorkoutPlan, WorkoutSession

    member = member_of(db, user)
    if not member:
        return None
    ensure_plan_feature(db, member.gym_id, "wellness")

    today = datetime.now(UTC).date()
    checkin = db.scalar(
        select(RecoveryCheckin)
        .where(RecoveryCheckin.member_id == member.id, RecoveryCheckin.checkin_on == today)
    )
    if not checkin:
        return None

    plan = db.scalar(
        select(WorkoutPlan)
        .where(WorkoutPlan.member_id == member.id, WorkoutPlan.status == "active")
    )
    if not plan:
        return None

    sessions = list(db.scalars(
        select(WorkoutSession)
        .where(WorkoutSession.plan_id == plan.id)
        .order_by(WorkoutSession.day_index)
    ))
    if not sessions:
        return None

    s = sessions[0]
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

    planned = PlannedSession(
        name=s.name,
        focus=s.focus,
        exercises=exercises_list,
        est_minutes=s.est_minutes,
    )

    wellness_input = DailyWellnessInput(
        readiness_score=checkin.score,
        soreness=checkin.soreness,
        stress=checkin.stress,
        sleep_hours=float(checkin.sleep_hours),
    )

    from trania_engines.catalog import prettify

    out = asdict(autoregulate_session(planned, wellness_input))
    for key in ("coach_advice",):
        if isinstance(out.get(key), str):
            out[key] = prettify(out[key])
    if isinstance(out.get("modifications"), list):
        out["modifications"] = [prettify(m) for m in out["modifications"]]
    return out


