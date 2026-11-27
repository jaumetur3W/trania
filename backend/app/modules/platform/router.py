"""Métricas de la plataforma para el SUPERADMIN (sin gimnasio) y contador anónimo de visitas a la web."""
import time
from collections import defaultdict, deque
from datetime import UTC, date, datetime, timedelta
from threading import Lock

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel
from sqlalchemy import and_, func, literal_column, select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from app.core.deps import DbSession, require
from app.core.permissions import Permission
from app.models import (
    ExerciseLog,
    Gym,
    SetLog,
    SiteVisit,
    User,
    WorkoutLog,
    WorkoutPlan,
)
from app.models import Role as RoleModel

router = APIRouter(tags=["platform"])

# ---------------------------------------------------------------- visitas (anónimas)
_BOT = ("bot", "crawl", "spider", "slurp", "preview", "monitor", "headless", "curl/", "wget/", "python-requests")
_WINDOW_SECONDS, _MAX_PER_WINDOW = 60, 30
_hits: dict[str, deque[float]] = defaultdict(deque)
_guard = Lock()


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",", 1)[0].strip() or "unknown"
    return request.client.host if request.client else "unknown"


def _allowed(ip: str) -> bool:
    """Límite en memoria (no se guarda nada en disco): evita inflar el contador a base de peticiones."""
    now = time.monotonic()
    with _guard:
        q = _hits[ip]
        while q and now - q[0] > _WINDOW_SECONDS:
            q.popleft()
        if len(q) >= _MAX_PER_WINDOW:
            return False
        q.append(now)
        if len(_hits) > 5000:   # no crecer sin límite
            for k in [k for k, v in _hits.items() if not v or now - v[-1] > _WINDOW_SECONDS][:2500]:
                _hits.pop(k, None)
        return True


@router.post("/public/visit", status_code=204)
def register_visit(request: Request, db: DbSession) -> Response:
    """Suma 1 al contador del día. NO guarda IP, navegador ni ningún identificador: solo un número por día.
    Ignora robots evidentes y limita el ritmo por IP (solo en memoria)."""
    ua = (request.headers.get("user-agent") or "").lower()
    if ua and not any(token in ua for token in _BOT) and _allowed(_client_ip(request)):
        today = datetime.now(UTC).date()
        db.execute(
            pg_insert(SiteVisit).values(day=today, views=1)
            .on_conflict_do_update(index_elements=[SiteVisit.day], set_={"views": SiteVisit.views + 1})
        )
        db.commit()
    return Response(status_code=204)


# ---------------------------------------------------------------- métricas
class DayPoint(BaseModel):
    day: date
    value: int


class VisitsOut(BaseModel):
    today: int
    last_7d: int
    last_30d: int
    total: int
    series: list[DayPoint]


class UsersOut(BaseModel):
    total: int
    new_7d: int
    new_30d: int
    active_7d: int
    personal: int          # entrenan por su cuenta (espacio personal)
    gym_members: int       # socios de un gimnasio
    staff: int             # entrenadores y administradores de gimnasio
    series: list[DayPoint]


class GymsOut(BaseModel):
    total: int
    new_30d: int
    by_plan: dict[str, int]


class TrainingOut(BaseModel):
    workouts_total: int
    workouts_7d: int
    workouts_30d: int
    athletes_7d: int       # personas distintas que han entrenado en los últimos 7 días
    sets_30d: int
    routines_active: int
    routines_30d: int
    series: list[DayPoint]


class PlatformSummary(BaseModel):
    generated_at: datetime
    days: int
    visits: VisitsOut
    users: UsersOut
    gyms: GymsOut
    training: TrainingOut


def _fill(rows: list[tuple[date, int]], start: date, days: int) -> list[DayPoint]:
    """Serie diaria sin huecos (los días sin datos valen 0)."""
    by_day = {d: int(v) for d, v in rows}
    return [DayPoint(day=start + timedelta(days=i), value=by_day.get(start + timedelta(days=i), 0)) for i in range(days)]


@router.get("/platform/summary", response_model=PlatformSummary)
def platform_summary(
    db: DbSession,
    days: int = Query(30, ge=7, le=90),
    actor: User = Depends(require(Permission.GYMS_READ_ALL)),   # solo SUPERADMIN
) -> PlatformSummary:
    """Panorama de toda la plataforma: visitas, altas, entrenos y gimnasios. Solo agregados; ningún dato personal."""
    now = datetime.now(UTC)
    today = now.date()
    start = today - timedelta(days=days - 1)
    d7, d30 = now - timedelta(days=7), now - timedelta(days=30)
    start_dt = datetime(start.year, start.month, start.day, tzinfo=UTC)

    def count(stmt) -> int:
        return int(db.scalar(stmt) or 0)

    def day_of(col):
        # literal (no parámetro): con un parámetro, SELECT y GROUP BY serían expresiones distintas para Postgres
        return func.date(func.timezone(literal_column("'UTC'"), col))   # día UTC, no el de la sesión de la BD

    # --- visitas
    vis_rows = db.execute(select(SiteVisit.day, SiteVisit.views).where(SiteVisit.day >= start)).all()
    visits = VisitsOut(
        today=count(select(SiteVisit.views).where(SiteVisit.day == today)),
        last_7d=count(select(func.sum(SiteVisit.views)).where(SiteVisit.day > today - timedelta(days=7))),
        last_30d=count(select(func.sum(SiteVisit.views)).where(SiteVisit.day > today - timedelta(days=30))),
        total=count(select(func.sum(SiteVisit.views))),
        series=_fill([(r[0], r[1]) for r in vis_rows], start, days),
    )

    # --- usuarios (sin los SUPERADMIN: son la propia plataforma)
    person = and_(User.deleted_at.is_(None), RoleModel.name != "SUPERADMIN")
    base = select(func.count(User.id)).join(RoleModel, RoleModel.id == User.role_id)
    by_group = db.execute(
        select(Gym.kind, RoleModel.name, func.count(User.id))
        .join(Gym, Gym.id == User.gym_id).join(RoleModel, RoleModel.id == User.role_id)
        .where(person).group_by(Gym.kind, RoleModel.name)).all()
    personal = sum(n for kind, _role, n in by_group if kind == "personal")
    staff = sum(n for kind, role, n in by_group if kind == "gym" and role in ("ADMIN", "TRAINER"))
    gym_members = sum(n for kind, role, n in by_group if kind == "gym" and role == "MEMBER")
    new_rows = db.execute(
        select(day_of(User.created_at), func.count(User.id)).join(RoleModel, RoleModel.id == User.role_id)
        .where(RoleModel.name != "SUPERADMIN", User.created_at >= start_dt).group_by(day_of(User.created_at))).all()
    users = UsersOut(
        total=count(base.where(person)),
        new_7d=count(base.where(RoleModel.name != "SUPERADMIN", User.created_at >= d7)),
        new_30d=count(base.where(RoleModel.name != "SUPERADMIN", User.created_at >= d30)),
        active_7d=count(base.where(person, User.last_login_at >= d7)),
        personal=int(personal),
        gym_members=int(gym_members),
        staff=int(staff),
        series=_fill([(r[0], r[1]) for r in new_rows], start, days),
    )

    # --- gimnasios (los espacios personales no son gimnasios)
    real_gym = Gym.kind == "gym"
    gyms = GymsOut(
        total=count(select(func.count(Gym.id)).where(real_gym)),
        new_30d=count(select(func.count(Gym.id)).where(real_gym, Gym.created_at >= d30)),
        by_plan={p: int(n) for p, n in db.execute(
            select(Gym.plan_tier, func.count(Gym.id)).where(real_gym).group_by(Gym.plan_tier)).all()},
    )

    # --- entrenos
    done = WorkoutLog.status == "completed"
    wk_rows = db.execute(
        select(day_of(WorkoutLog.finished_at), func.count(WorkoutLog.id))
        .where(done, WorkoutLog.finished_at >= start_dt).group_by(day_of(WorkoutLog.finished_at))).all()
    training = TrainingOut(
        workouts_total=count(select(func.count(WorkoutLog.id)).where(done)),
        workouts_7d=count(select(func.count(WorkoutLog.id)).where(done, WorkoutLog.finished_at >= d7)),
        workouts_30d=count(select(func.count(WorkoutLog.id)).where(done, WorkoutLog.finished_at >= d30)),
        athletes_7d=count(select(func.count(func.distinct(WorkoutLog.member_id))).where(done, WorkoutLog.finished_at >= d7)),
        sets_30d=count(
            select(func.count(SetLog.id))
            .join(ExerciseLog, ExerciseLog.id == SetLog.exercise_log_id)
            .join(WorkoutLog, WorkoutLog.id == ExerciseLog.workout_log_id)
            .where(done, WorkoutLog.finished_at >= d30, SetLog.is_warmup.is_(False))),
        routines_active=count(select(func.count(WorkoutPlan.id)).where(WorkoutPlan.status == "active")),
        routines_30d=count(select(func.count(WorkoutPlan.id)).where(WorkoutPlan.created_at >= d30)),
        series=_fill([(r[0], r[1]) for r in wk_rows], start, days),
    )
    return PlatformSummary(generated_at=now, days=days, visits=visits, users=users, gyms=gyms, training=training)
