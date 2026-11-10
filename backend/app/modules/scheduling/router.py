import uuid
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.core import audit
from app.core.config import get_settings
from app.core.deps import CurrentUser, DbSession, has_permission, require
from app.core.permissions import Permission
from app.core.tenancy import GymId, employee_of, get_in_gym, get_scoped, member_of
from app.models import Attendance, Booking, Employee, Gym, GymClass, Member, Room, Schedule, User
from app.modules.memberships.logic import member_has_valid_membership
from app.modules.scheduling.schemas import (
    AttendanceIn,
    AttendanceOut,
    BookingIn,
    BookingOut,
    ClassIn,
    ClassOut,
    ClassUpdate,
    ReassignIn,
    RecurringIn,
    RecurringOut,
    ScheduleIn,
    ScheduleOut,
    ScheduleUpdate,
)

router = APIRouter(tags=["scheduling"])


def _trainer(db, gym_id, trainer_id) -> Employee | None:
    if trainer_id is None:
        return None
    t = get_in_gym(db, Employee, trainer_id, gym_id, "Profesor")
    if not t.is_trainer or not t.is_active:
        raise HTTPException(422, "El empleado indicado no es un entrenador activo")
    return t


def _conflict(db, *, gym_id, starts, ends, room_id=None, trainer_id=None, exclude=None) -> str | None:
    """Devuelve el motivo del conflicto (sala o profesor ocupados) o None."""
    base = [Schedule.gym_id == gym_id, Schedule.status == "scheduled", Schedule.starts_at < ends, Schedule.ends_at > starts]
    if exclude:
        base.append(Schedule.id != exclude)
    if room_id and db.scalar(select(Schedule.id).where(*base, Schedule.room_id == room_id).limit(1)):
        return "La sala está ocupada en ese horario"
    if trainer_id and db.scalar(select(Schedule.id).where(*base, Schedule.trainer_id == trainer_id).limit(1)):
        return "El profesor ya tiene otra sesión en ese horario"
    return None


def _promote_waitlist(db, s: Schedule) -> int:
    """Si hay plazas libres, asciende la lista de espera por orden de llegada."""
    booked = db.scalar(select(func.count(Booking.id)).where(Booking.schedule_id == s.id, Booking.status == "booked")) or 0
    n = 0
    for b in db.scalars(select(Booking).where(Booking.schedule_id == s.id, Booking.status == "waitlist").order_by(Booking.created_at)):
        if booked >= s.capacity:
            break
        b.status = "booked"
        booked += 1
        n += 1
    return n


# ------------------------------ clases ------------------------------
@router.post("/classes", response_model=ClassOut, status_code=201)
def create_class(body: ClassIn, db: DbSession, gym_id: GymId,
                 actor: User = Depends(require(Permission.CLASSES_MANAGE))) -> GymClass:
    _trainer(db, gym_id, body.default_trainer_id)
    c = GymClass(gym_id=gym_id, **body.model_dump())
    db.add(c)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Ya existe una clase con ese nombre") from None
    audit.record(db, action="class.create", entity_type="class", entity_id=c.id,
                 actor_user_id=actor.id, gym_id=gym_id)
    db.commit()
    return c


@router.get("/classes", response_model=list[ClassOut])
def list_classes(db: DbSession, gym_id: GymId,
                 actor: User = Depends(require(Permission.CLASSES_READ))) -> list[GymClass]:
    return list(db.scalars(select(GymClass).where(GymClass.gym_id == gym_id, GymClass.is_active.is_(True))
                           .order_by(func.lower(GymClass.name))))


@router.patch("/classes/{class_id}", response_model=ClassOut)
def update_class(class_id: uuid.UUID, body: ClassUpdate, db: DbSession,
                 actor: User = Depends(require(Permission.CLASSES_MANAGE))) -> GymClass:
    c = get_scoped(db, GymClass, class_id, actor, "Clase")
    changes = body.model_dump(exclude_unset=True)
    if "default_trainer_id" in changes:
        _trainer(db, c.gym_id, changes["default_trainer_id"])
    for k, v in changes.items():
        setattr(c, k, v)
    audit.record(db, action="class.update", entity_type="class", entity_id=c.id,
                 actor_user_id=actor.id, gym_id=c.gym_id)
    db.commit()
    return c


# ------------------------------ sesiones ------------------------------
def _counts(db, schedule_ids: list[uuid.UUID]) -> dict[tuple[uuid.UUID, str], int]:
    if not schedule_ids:
        return {}
    rows = db.execute(select(Booking.schedule_id, Booking.status, func.count(Booking.id))
                      .where(Booking.schedule_id.in_(schedule_ids), Booking.status.in_(("booked", "waitlist")))
                      .group_by(Booking.schedule_id, Booking.status)).all()
    return {(r[0], r[1]): r[2] for r in rows}


def _out(s: Schedule, counts) -> ScheduleOut:
    return ScheduleOut(id=s.id, gym_id=s.gym_id, class_id=s.class_id, room_id=s.room_id,
                       trainer_id=s.trainer_id, starts_at=s.starts_at, ends_at=s.ends_at,
                       capacity=s.capacity, status=s.status,
                       booked_count=counts.get((s.id, "booked"), 0),
                       waitlist_count=counts.get((s.id, "waitlist"), 0))


@router.post("/schedules", response_model=ScheduleOut, status_code=201)
def create_schedule(body: ScheduleIn, db: DbSession, gym_id: GymId,
                    actor: User = Depends(require(Permission.CLASSES_MANAGE))) -> ScheduleOut:
    cls = get_in_gym(db, GymClass, body.class_id, gym_id, "Clase")
    room = get_in_gym(db, Room, body.room_id, gym_id, "Sala") if body.room_id else None
    trainer_id = body.trainer_id or cls.default_trainer_id  # por defecto, el profesor habitual de la clase
    _trainer(db, gym_id, trainer_id)
    ends = body.ends_at or body.starts_at + timedelta(minutes=cls.duration_minutes)
    if ends <= body.starts_at:
        raise HTTPException(422, "ends_at debe ser posterior a starts_at")
    capacity = body.capacity or cls.default_capacity or (room.capacity if room else None)
    if not capacity:
        raise HTTPException(422, "Indica el aforo (capacity)")
    if room and capacity > room.capacity:
        raise HTTPException(422, f"El aforo supera la capacidad de la sala ({room.capacity})")
    why = _conflict(db, gym_id=gym_id, starts=body.starts_at, ends=ends, room_id=body.room_id, trainer_id=trainer_id)
    if why:
        raise HTTPException(409, why)
    s = Schedule(gym_id=gym_id, class_id=cls.id, room_id=body.room_id, trainer_id=trainer_id,
                 starts_at=body.starts_at, ends_at=ends, capacity=capacity)
    db.add(s)
    db.flush()
    audit.record(db, action="schedule.create", entity_type="schedule", entity_id=s.id,
                 actor_user_id=actor.id, gym_id=gym_id)
    db.commit()
    return _out(s, {})


@router.get("/schedules", response_model=list[ScheduleOut])
def list_schedules(db: DbSession, gym_id: GymId, date_from: datetime | None = None,
                   date_to: datetime | None = None, include_cancelled: bool = False,
                   actor: User = Depends(require(Permission.CLASSES_READ))) -> list[ScheduleOut]:
    q = select(Schedule).where(Schedule.gym_id == gym_id)
    if not include_cancelled:
        q = q.where(Schedule.status == "scheduled")
    q = q.where(Schedule.starts_at >= (date_from or datetime.now(UTC) - timedelta(days=1)))
    if date_to:
        q = q.where(Schedule.starts_at < date_to)
    rows = list(db.scalars(q.order_by(Schedule.starts_at).limit(500)))
    counts = _counts(db, [s.id for s in rows])
    return [_out(s, counts) for s in rows]


@router.patch("/schedules/{schedule_id}", response_model=ScheduleOut)
def update_schedule(schedule_id: uuid.UUID, body: ScheduleUpdate, db: DbSession,
                    actor: User = Depends(require(Permission.CLASSES_MANAGE))) -> ScheduleOut:
    """Cambia profesor, sala, aforo u horario de una sesión futura (con control de conflictos)."""
    s = get_scoped(db, Schedule, schedule_id, actor, "Sesión")
    if s.status != "scheduled" or s.starts_at <= datetime.now(UTC):
        raise HTTPException(409, "Solo se pueden modificar sesiones futuras no canceladas")
    ch = body.model_dump(exclude_unset=True)
    if "trainer_id" in ch:
        _trainer(db, s.gym_id, ch["trainer_id"])
    if ch.get("room_id"):
        get_in_gym(db, Room, ch["room_id"], s.gym_id, "Sala")
    starts, ends = ch.get("starts_at", s.starts_at), ch.get("ends_at", s.ends_at)
    if "starts_at" in ch and "ends_at" not in ch:
        ends = starts + (s.ends_at - s.starts_at)  # conserva la duración
    if ends <= starts:
        raise HTTPException(422, "ends_at debe ser posterior a starts_at")
    room_id = ch.get("room_id", s.room_id)
    trainer_id = ch.get("trainer_id", s.trainer_id)
    cap = ch.get("capacity", s.capacity)
    room = db.get(Room, room_id) if room_id else None
    if room and cap > room.capacity:
        raise HTTPException(422, f"El aforo supera la capacidad de la sala ({room.capacity})")
    booked = db.scalar(select(func.count(Booking.id)).where(Booking.schedule_id == s.id, Booking.status == "booked")) or 0
    if cap < booked:
        raise HTTPException(409, f"Hay {booked} reservas confirmadas; cancela alguna antes de reducir el aforo")
    why = _conflict(db, gym_id=s.gym_id, starts=starts, ends=ends, room_id=room_id, trainer_id=trainer_id, exclude=s.id)
    if why:
        raise HTTPException(409, why)
    s.starts_at, s.ends_at, s.room_id, s.trainer_id, s.capacity = starts, ends, room_id, trainer_id, cap
    promoted = _promote_waitlist(db, s)
    audit.record(db, action="schedule.update", entity_type="schedule", entity_id=s.id, actor_user_id=actor.id,
                 gym_id=s.gym_id, details={"fields": sorted(ch), "promoted": promoted})
    db.commit()
    return _out(s, _counts(db, [s.id]))


@router.post("/schedules/recurring", response_model=RecurringOut, status_code=201)
def create_recurring(body: RecurringIn, db: DbSession, gym_id: GymId,
                     actor: User = Depends(require(Permission.CLASSES_MANAGE))) -> RecurringOut:
    """Crea la misma clase en varios días de la semana durante N semanas, en la hora local del gimnasio.
    Todo o nada: si una sesión choca (sala/profesor), no se crea ninguna."""
    cls = get_in_gym(db, GymClass, body.class_id, gym_id, "Clase")
    room = get_in_gym(db, Room, body.room_id, gym_id, "Sala") if body.room_id else None
    trainer_id = body.trainer_id or cls.default_trainer_id
    _trainer(db, gym_id, trainer_id)
    capacity = body.capacity or cls.default_capacity or (room.capacity if room else None)
    if not capacity:
        raise HTTPException(422, "Indica el aforo (capacity)")
    if room and capacity > room.capacity:
        raise HTTPException(422, f"El aforo supera la capacidad de la sala ({room.capacity})")
    tz = ZoneInfo(db.get(Gym, gym_id).timezone)
    series = uuid.uuid4()
    made: list[Schedule] = []
    now = datetime.now(UTC)
    for w in range(body.weeks):
        for wd in sorted(body.weekdays):
            day = body.start_date + timedelta(days=w * 7)
            day = day + timedelta(days=(wd - day.weekday()) % 7)
            starts = datetime.combine(day, body.start_time, tzinfo=tz).astimezone(UTC)
            if starts <= now:
                continue
            ends = starts + timedelta(minutes=cls.duration_minutes)
            why = _conflict(db, gym_id=gym_id, starts=starts, ends=ends, room_id=body.room_id, trainer_id=trainer_id)
            if why is None:  # también contra las sesiones de esta misma serie aún no persistidas
                why = next((("Conflicto dentro de la serie") for m in made if m.starts_at < ends and m.ends_at > starts), None)
            if why:
                db.rollback()
                raise HTTPException(409, f"{why} ({starts.astimezone(tz):%d/%m/%Y %H:%M})")
            sess = Schedule(gym_id=gym_id, class_id=cls.id, room_id=body.room_id, trainer_id=trainer_id,
                            starts_at=starts, ends_at=ends, capacity=capacity, series_id=series)
            db.add(sess)
            db.flush()
            made.append(sess)
            if len(made) > 200:
                db.rollback()
                raise HTTPException(422, "Demasiadas sesiones (máximo 200)")
    if not made:
        raise HTTPException(422, "Ninguna sesión futura con esos parámetros")
    audit.record(db, action="schedule.recurring", entity_type="schedule", entity_id=series, actor_user_id=actor.id,
                 gym_id=gym_id, details={"created": len(made)})
    db.commit()
    return RecurringOut(series_id=series, created=len(made), sessions=[_out(m, {}) for m in made])


@router.post("/classes/{class_id}/reassign-trainer", response_model=ClassOut)
def reassign_trainer(class_id: uuid.UUID, body: ReassignIn, db: DbSession,
                     actor: User = Depends(require(Permission.CLASSES_MANAGE))) -> GymClass:
    """Cambia el profesor habitual de la clase y de todas sus sesiones futuras (útil en bajas o relevos).
    Si el nuevo profesor tiene un choque en alguna sesión, no se cambia ninguna."""
    c = get_scoped(db, GymClass, class_id, actor, "Clase")
    _trainer(db, c.gym_id, body.trainer_id)
    since = datetime.combine(body.from_date, datetime.min.time(), tzinfo=UTC) if body.from_date else datetime.now(UTC)
    future = list(db.scalars(select(Schedule).where(Schedule.class_id == c.id, Schedule.status == "scheduled",
                                                    Schedule.starts_at >= since)))
    if body.trainer_id:
        for sess in future:
            why = _conflict(db, gym_id=c.gym_id, starts=sess.starts_at, ends=sess.ends_at,
                            trainer_id=body.trainer_id, exclude=sess.id)
            if why:
                raise HTTPException(409, f"{why} ({sess.starts_at:%d/%m/%Y %H:%M} UTC)")
    c.default_trainer_id = body.trainer_id
    for sess in future:
        sess.trainer_id = body.trainer_id
    audit.record(db, action="class.reassign_trainer", entity_type="class", entity_id=c.id, actor_user_id=actor.id,
                 gym_id=c.gym_id, details={"sessions": len(future)})
    db.commit()
    return c


@router.get("/employees/{employee_id}/schedule", response_model=list[ScheduleOut], tags=["employees"])
def trainer_schedule(employee_id: uuid.UUID, db: DbSession, date_from: datetime | None = None,
                     date_to: datetime | None = None,
                     actor: User = Depends(require(Permission.CLASSES_READ))) -> list[ScheduleOut]:
    """Sesiones que imparte un profesor. Un TRAINER solo puede consultar las suyas."""
    emp = get_scoped(db, Employee, employee_id, actor, "Empleado")
    if has_permission(actor, Permission.CLASSES_MANAGE) is False:
        mine = employee_of(db, actor)
        if mine is None or mine.id != emp.id:
            raise HTTPException(404, "Empleado no encontrado")
    q = select(Schedule).where(Schedule.trainer_id == emp.id, Schedule.status == "scheduled",
                               Schedule.starts_at >= (date_from or datetime.now(UTC)))
    if date_to:
        q = q.where(Schedule.starts_at < date_to)
    rows = list(db.scalars(q.order_by(Schedule.starts_at).limit(500)))
    counts = _counts(db, [r.id for r in rows])
    return [_out(r, counts) for r in rows]


@router.get("/me/teaching", response_model=list[ScheduleOut], tags=["me"])
def my_teaching(db: DbSession, actor: User = Depends(require(Permission.CLASSES_READ))) -> list[ScheduleOut]:
    emp = employee_of(db, actor)
    if emp is None:
        return []
    rows = list(db.scalars(select(Schedule).where(Schedule.trainer_id == emp.id, Schedule.status == "scheduled",
                                                  Schedule.starts_at >= datetime.now(UTC)).order_by(Schedule.starts_at).limit(200)))
    counts = _counts(db, [r.id for r in rows])
    return [_out(r, counts) for r in rows]


@router.post("/schedules/{schedule_id}/cancel", response_model=ScheduleOut)
def cancel_schedule(schedule_id: uuid.UUID, db: DbSession,
                    actor: User = Depends(require(Permission.CLASSES_MANAGE))) -> ScheduleOut:
    s = get_scoped(db, Schedule, schedule_id, actor, "Sesión")
    if s.status == "cancelled":
        raise HTTPException(409, "La sesión ya está cancelada")
    s.status = "cancelled"
    now = datetime.now(UTC)
    for b in db.scalars(select(Booking).where(Booking.schedule_id == s.id,
                                              Booking.status.in_(("booked", "waitlist")))):
        b.status, b.cancelled_at = "cancelled", now
    audit.record(db, action="schedule.cancel", entity_type="schedule", entity_id=s.id,
                 actor_user_id=actor.id, gym_id=s.gym_id)
    db.commit()
    return _out(s, _counts(db, [s.id]))


# ------------------------------ reservas ------------------------------
def _resolve_member(db, actor: User, body: BookingIn, gym_id: uuid.UUID) -> Member:
    if has_permission(actor, Permission.BOOKINGS_MANAGE):
        if body.member_id is None:
            raise HTTPException(422, "member_id es obligatorio")
        return get_in_gym(db, Member, body.member_id, gym_id, "Socio")
    if has_permission(actor, Permission.BOOKINGS_SELF):
        me = member_of(db, actor)
        if me is None or (body.member_id and body.member_id != me.id):
            raise HTTPException(403, "Solo puedes reservar para ti mismo")
        return me
    raise HTTPException(403, "Permiso insuficiente")


@router.post("/schedules/{schedule_id}/bookings", response_model=BookingOut, status_code=201)
def book(schedule_id: uuid.UUID, body: BookingIn, db: DbSession, actor: CurrentUser) -> Booking:
    if not (has_permission(actor, Permission.BOOKINGS_MANAGE) or has_permission(actor, Permission.BOOKINGS_SELF)):
        raise HTTPException(403, "Permiso insuficiente")
    s = db.scalar(select(Schedule).where(Schedule.id == schedule_id).with_for_update())  # serializa reservas
    if s is None:
        raise HTTPException(404, "Sesión no encontrada")
    get_scoped(db, Schedule, schedule_id, actor, "Sesión")
    member = _resolve_member(db, actor, body, s.gym_id)
    if s.status != "scheduled" or s.starts_at <= datetime.now(UTC):
        raise HTTPException(409, "La sesión no admite reservas")
    window = get_settings().booking_window_days
    if s.starts_at > datetime.now(UTC) + timedelta(days=window):
        raise HTTPException(409, f"Las clases solo se pueden reservar con {window} días de antelación como máximo")
    if member.status != "active":
        raise HTTPException(409, "El socio está de baja")
    if not member_has_valid_membership(db, member.id, s.starts_at.date()):
        raise HTTPException(409, "El socio no tiene membresía vigente para esa fecha")
    booked = db.scalar(select(func.count(Booking.id)).where(Booking.schedule_id == s.id,
                                                            Booking.status == "booked")) or 0
    b = Booking(gym_id=s.gym_id, schedule_id=s.id, member_id=member.id,
                status="booked" if booked < s.capacity else "waitlist")
    db.add(b)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "El socio ya tiene una reserva en esta sesión") from None
    audit.record(db, action="booking.create", entity_type="booking", entity_id=b.id,
                 actor_user_id=actor.id, gym_id=s.gym_id, details={"status": b.status})
    db.commit()
    return b


@router.delete("/bookings/{booking_id}", response_model=BookingOut)
def cancel_booking(booking_id: uuid.UUID, db: DbSession, actor: CurrentUser) -> Booking:
    """Cancela una reserva y, si liberaba plaza, asciende al primero de la lista de espera."""
    b = get_scoped(db, Booking, booking_id, actor, "Reserva")
    if not has_permission(actor, Permission.BOOKINGS_MANAGE):
        me = member_of(db, actor) if has_permission(actor, Permission.BOOKINGS_SELF) else None
        if me is None or me.id != b.member_id:
            raise HTTPException(404, "Reserva no encontrada")
    if b.status == "cancelled":
        raise HTTPException(409, "La reserva ya está cancelada")
    s = db.scalar(select(Schedule).where(Schedule.id == b.schedule_id).with_for_update())
    was_booked = b.status == "booked"
    b.status, b.cancelled_at = "cancelled", datetime.now(UTC)
    promoted = None
    if was_booked:
        promoted = db.scalar(select(Booking).where(Booking.schedule_id == s.id, Booking.status == "waitlist")
                             .order_by(Booking.created_at).limit(1))
        if promoted:
            promoted.status = "booked"
    audit.record(db, action="booking.cancel", entity_type="booking", entity_id=b.id,
                 actor_user_id=actor.id, gym_id=b.gym_id,
                 details={"promoted": str(promoted.id) if promoted else None})
    db.commit()
    return b


@router.get("/schedules/{schedule_id}/bookings", response_model=list[BookingOut])
def list_bookings(schedule_id: uuid.UUID, db: DbSession,
                  actor: User = Depends(require(Permission.BOOKINGS_MANAGE))) -> list[Booking]:
    s = get_scoped(db, Schedule, schedule_id, actor, "Sesión")
    return list(db.scalars(select(Booking).where(Booking.schedule_id == s.id, Booking.status != "cancelled")
                           .order_by(Booking.created_at)))


@router.get("/me/bookings", response_model=list[BookingOut], tags=["me"])
def my_bookings(db: DbSession, user: CurrentUser) -> list[Booking]:
    me = member_of(db, user)
    if me is None:
        return []
    return list(db.scalars(select(Booking).where(Booking.member_id == me.id, Booking.status != "cancelled")
                           .order_by(Booking.created_at.desc()).limit(100)))


# ------------------------------ asistencia ------------------------------
@router.post("/schedules/{schedule_id}/attendance", response_model=AttendanceOut, status_code=201)
def mark_attendance(schedule_id: uuid.UUID, body: AttendanceIn, db: DbSession,
                    actor: User = Depends(require(Permission.ATTENDANCE_MANAGE))) -> Attendance:
    s = get_scoped(db, Schedule, schedule_id, actor, "Sesión")
    if s.status != "scheduled":
        raise HTTPException(409, "La sesión está cancelada")
    member = get_in_gym(db, Member, body.member_id, s.gym_id, "Socio")
    if not db.scalar(select(Booking.id).where(Booking.schedule_id == s.id, Booking.member_id == member.id,
                                              Booking.status == "booked")):
        raise HTTPException(409, "El socio no tiene plaza reservada en esta sesión")
    a = Attendance(gym_id=s.gym_id, schedule_id=s.id, member_id=member.id, recorded_by=actor.id)
    db.add(a)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Asistencia ya registrada") from None
    audit.record(db, action="attendance.mark", entity_type="attendance", entity_id=a.id,
                 actor_user_id=actor.id, gym_id=s.gym_id)
    db.commit()
    return a


@router.get("/schedules/{schedule_id}/attendance", response_model=list[AttendanceOut])
def list_attendance(schedule_id: uuid.UUID, db: DbSession,
                    actor: User = Depends(require(Permission.ATTENDANCE_MANAGE))) -> list[Attendance]:
    s = get_scoped(db, Schedule, schedule_id, actor, "Sesión")
    return list(db.scalars(select(Attendance).where(Attendance.schedule_id == s.id)
                           .order_by(Attendance.checked_in_at)))
