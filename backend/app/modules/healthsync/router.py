"""Sincronización con HealthKit / Health Connect y seguimiento de nutrición.

Son datos de salud: exigen el perfil deportivo con consentimiento y, además, un consentimiento explícito y revocable
por categoría (body, recovery, activity, nutrition). Revocar borra lo importado. La auditoría registra QUÉ se hizo,
nunca los valores. Una medida manual del mismo día nunca se pisa con una importada.
"""
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert

from app.core import audit
from app.core.deps import DbSession, require
from app.core.permissions import Permission
from app.core.plans_guard import ensure_plan_feature
from app.models import BodyMeasurement, HealthSample, HealthSyncConsent, Member, NutritionTarget, User
from app.modules.healthsync.schemas import (
    CATEGORIES,
    KINDS,
    ConsentOut,
    IngestOut,
    NutritionDay,
    NutritionSummary,
    SampleOut,
    SamplesIn,
    TargetIn,
    TargetOut,
)
from app.modules.members.router import _visible as visible_member
from app.modules.wellness.router import _me, _require_consent

router = APIRouter(tags=["health"])
SELF = Depends(require(Permission.WORKOUTS_SELF))
READ = Depends(require(Permission.WORKOUTS_READ))
WRITE = Depends(require(Permission.SPORT_WRITE))
DISCLAIMER = ("Seguimiento orientativo. No sustituye a un dietista-nutricionista ni a un profesional sanitario.")
_BODY_FIELDS = {"weight_kg": "weight_kg", "body_fat_pct": "body_fat_pct"}  # kinds que alimentan BodyMeasurement


def _granted(db, member: Member) -> set[str]:
    return set(db.scalars(select(HealthSyncConsent.category).where(HealthSyncConsent.member_id == member.id)))


# ------------------------------------------------------------------ consentimientos
@router.get("/me/health/consents", response_model=list[ConsentOut])
def my_consents(db: DbSession, user: User = SELF) -> list[ConsentOut]:
    granted = _granted(db, _me(db, user))
    return [ConsentOut(category=c, granted=c in granted) for c in CATEGORIES]


@router.put("/me/health/consents/{category}", response_model=ConsentOut)
def grant_consent(category: str, db: DbSession, user: User = SELF) -> ConsentOut:
    if category not in CATEGORIES:
        raise HTTPException(404, "Categoría no encontrada")
    member = _me(db, user)
    _require_consent(db, member)
    db.execute(insert(HealthSyncConsent).values(id=uuid.uuid4(), gym_id=member.gym_id, member_id=member.id, category=category)
               .on_conflict_do_nothing(index_elements=["member_id", "category"]))
    audit.record(db, action="health.consent.grant", entity_type="member", entity_id=member.id, actor_user_id=user.id,
                 gym_id=member.gym_id, details={"category": category})
    db.commit()
    return ConsentOut(category=category, granted=True)


@router.delete("/me/health/consents/{category}", status_code=204)
def revoke_consent(category: str, db: DbSession, user: User = SELF) -> Response:
    """Revoca el consentimiento y borra lo importado de esa categoría (RGPD art. 7.3)."""
    if category not in CATEGORIES:
        raise HTTPException(404, "Categoría no encontrada")
    member = _me(db, user)
    db.execute(delete(HealthSyncConsent).where(HealthSyncConsent.member_id == member.id,
                                               HealthSyncConsent.category == category))
    kinds = [k for k, v in KINDS.items() if v[0] == category]
    db.execute(delete(HealthSample).where(HealthSample.member_id == member.id, HealthSample.kind.in_(kinds)))
    audit.record(db, action="health.consent.revoke", entity_type="member", entity_id=member.id, actor_user_id=user.id,
                 gym_id=member.gym_id, details={"category": category})
    db.commit()
    return Response(status_code=204)


# ------------------------------------------------------------------ ingesta
def _apply_to_measurements(db, member: Member, rows: list[tuple]) -> int:
    """Vuelca peso/%graso importados en las medidas corporales sin pisar lo escrito a mano.

    Solo se rellena un campo vacío o uno cuyo valor es el que se importó antes (no editado por el usuario)."""
    applied = 0
    for kind, day, value, previous in rows:
        field = _BODY_FIELDS[kind]
        row = db.scalar(select(BodyMeasurement).where(BodyMeasurement.member_id == member.id, BodyMeasurement.measured_on == day))
        if row is None:
            db.add(BodyMeasurement(gym_id=member.gym_id, member_id=member.id, measured_on=day, **{field: value}))
            applied += 1
            continue
        current = getattr(row, field)
        if current is None or (previous is not None and abs(float(current) - previous) < 0.05):
            setattr(row, field, value)
            applied += 1
    return applied


@router.post("/me/health/samples", response_model=IngestOut)
def ingest(body: SamplesIn, db: DbSession, user: User = SELF) -> IngestOut:
    member = _me(db, user)
    _require_consent(db, member)
    granted = _granted(db, member)
    today = datetime.now(UTC).date()
    saved = no_consent = bad = 0
    body_rows: list[tuple] = []
    for s in body.samples:
        category, lo, hi = KINDS[s.kind]
        if category not in granted:
            no_consent += 1
            continue
        if not (lo <= s.value <= hi) or s.day > today + timedelta(days=1):
            bad += 1
            continue
        prev = db.scalar(select(HealthSample.value).where(
            HealthSample.member_id == member.id, HealthSample.kind == s.kind,
            HealthSample.sampled_on == s.day, HealthSample.source == s.source))
        db.execute(insert(HealthSample).values(
            id=uuid.uuid4(), gym_id=member.gym_id, member_id=member.id, kind=s.kind, sampled_on=s.day,
            value=s.value, source=s.source, device=s.device,
        ).on_conflict_do_update(
            index_elements=["member_id", "kind", "sampled_on", "source"],
            set_={"value": s.value, "device": s.device, "updated_at": datetime.now(UTC)}))
        saved += 1
        if s.kind in _BODY_FIELDS:
            body_rows.append((s.kind, s.day, s.value, float(prev) if prev is not None else None))
    applied = _apply_to_measurements(db, member, body_rows)
    audit.record(db, action="health.sync", entity_type="member", entity_id=member.id, actor_user_id=user.id,
                 gym_id=member.gym_id, details={"saved": saved, "kinds": sorted({s.kind for s in body.samples})})
    db.commit()
    return IngestOut(saved=saved, skipped_no_consent=no_consent, skipped_out_of_range=bad, applied_to_measurements=applied)


def _samples(db, member: Member, kind: str | None, days: int) -> list[SampleOut]:
    ensure_plan_feature(db, member.gym_id, "wellness")
    since = datetime.now(UTC).date() - timedelta(days=days)
    q = select(HealthSample).where(HealthSample.member_id == member.id, HealthSample.sampled_on >= since)
    if kind:
        q = q.where(HealthSample.kind == kind)
    return [SampleOut(kind=r.kind, day=r.sampled_on, value=float(r.value), source=r.source, device=r.device)
            for r in db.scalars(q.order_by(HealthSample.sampled_on.desc(), HealthSample.kind))]


@router.get("/me/health/samples", response_model=list[SampleOut])
def my_samples(db: DbSession, kind: str | None = Query(None), days: int = Query(30, ge=1, le=365),
               user: User = SELF) -> list[SampleOut]:
    if kind is not None and kind not in KINDS:
        raise HTTPException(422, "Tipo de dato no soportado")
    return _samples(db, _me(db, user), kind, days)


@router.get("/members/{member_id}/health/samples", response_model=list[SampleOut])
def member_samples(member_id: uuid.UUID, db: DbSession, kind: str | None = Query(None),
                   days: int = Query(30, ge=1, le=365), actor: User = READ) -> list[SampleOut]:
    if kind is not None and kind not in KINDS:
        raise HTTPException(422, "Tipo de dato no soportado")
    return _samples(db, visible_member(db, actor, member_id), kind, days)


# ------------------------------------------------------------------ nutrición
def _target_out(t: NutritionTarget | None) -> TargetOut | None:
    return None if t is None else TargetOut(calories=t.calories, protein_g=t.protein_g, carbs_g=t.carbs_g, fat_g=t.fat_g)


def _save_target(db, member: Member, body: TargetIn, actor: User) -> TargetOut:
    _require_consent(db, member)
    t = db.scalar(select(NutritionTarget).where(NutritionTarget.member_id == member.id))
    if t is None:
        t = NutritionTarget(gym_id=member.gym_id, member_id=member.id)
        db.add(t)
    for k, v in body.model_dump().items():
        setattr(t, k, v)
    t.updated_at = datetime.now(UTC)
    audit.record(db, action="nutrition.target", entity_type="member", entity_id=member.id, actor_user_id=actor.id,
                 gym_id=member.gym_id)
    db.commit()
    return _target_out(t)  # type: ignore[return-value]


def _avg(vals: list[float]) -> float | None:
    return round(sum(vals) / len(vals), 1) if vals else None


def _nutrition(db, member: Member, days: int) -> NutritionSummary:
    ensure_plan_feature(db, member.gym_id, "wellness")
    since = datetime.now(UTC).date() - timedelta(days=days - 1)
    kinds = [k for k, v in KINDS.items() if v[0] == "nutrition"]
    by_day: dict = {}
    for r in db.scalars(select(HealthSample).where(HealthSample.member_id == member.id, HealthSample.kind.in_(kinds),
                                                    HealthSample.sampled_on >= since).order_by(HealthSample.sampled_on)):
        # si dos orígenes informan el mismo día se toma el mayor (suelen ser la misma comida duplicada, no sumada)
        cur = by_day.setdefault(r.sampled_on, {})
        cur[r.kind] = max(cur.get(r.kind, 0.0), float(r.value))
    target = _target_out(db.scalar(select(NutritionTarget).where(NutritionTarget.member_id == member.id)))
    rows = [NutritionDay(day=d, calories=v.get("calories"), protein_g=v.get("protein_g"), carbs_g=v.get("carbs_g"),
                         fat_g=v.get("fat_g"), fiber_g=v.get("fiber_g"), water_ml=v.get("water_ml"))
            for d, v in sorted(by_day.items())]
    cal = [r.calories for r in rows if r.calories]
    pro = [r.protein_g for r in rows if r.protein_g]
    cal_ad = round(100 * _avg(cal) / target.calories, 0) if cal and target and target.calories else None  # type: ignore[operator]
    pro_ad = round(100 * _avg(pro) / target.protein_g, 0) if pro and target and target.protein_g else None  # type: ignore[operator]
    notes: list[str] = []
    if len(rows) < 3:
        notes.append("Aún hay pocos días registrados: la media no es representativa.")
    if cal_ad is not None and cal_ad < 85:
        notes.append("Tu ingesta media de calorías está por debajo de tu objetivo.")
    if cal_ad is not None and cal_ad > 115:
        notes.append("Tu ingesta media de calorías supera tu objetivo.")
    if pro_ad is not None and pro_ad < 85:
        notes.append("La proteína media está por debajo de tu objetivo.")
    return NutritionSummary(target=target, days=rows, days_logged=len(rows), avg_calories=_avg(cal), avg_protein_g=_avg(pro),
                            calorie_adherence_pct=cal_ad, protein_adherence_pct=pro_ad, notes=notes, disclaimer=DISCLAIMER)


@router.get("/me/nutrition", response_model=NutritionSummary)
def my_nutrition(db: DbSession, days: int = Query(14, ge=1, le=90), user: User = SELF) -> NutritionSummary:
    return _nutrition(db, _me(db, user), days)


@router.put("/me/nutrition/target", response_model=TargetOut)
def my_target(body: TargetIn, db: DbSession, user: User = SELF) -> TargetOut:
    return _save_target(db, _me(db, user), body, user)


@router.get("/members/{member_id}/nutrition", response_model=NutritionSummary)
def member_nutrition(member_id: uuid.UUID, db: DbSession, days: int = Query(14, ge=1, le=90),
                     actor: User = READ) -> NutritionSummary:
    return _nutrition(db, visible_member(db, actor, member_id), days)


@router.put("/members/{member_id}/nutrition/target", response_model=TargetOut)
def member_target(member_id: uuid.UUID, body: TargetIn, db: DbSession, actor: User = WRITE) -> TargetOut:
    return _save_target(db, visible_member(db, actor, member_id), body, actor)
