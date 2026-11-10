import uuid
from datetime import date, datetime, time

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ClassIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str | None = Field(None, max_length=500)
    default_capacity: int | None = Field(None, gt=0, le=2000)
    duration_minutes: int = Field(60, gt=0, le=480)
    default_trainer_id: uuid.UUID | None = None


class ClassUpdate(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=100)
    description: str | None = Field(None, max_length=500)
    default_capacity: int | None = Field(None, gt=0, le=2000)
    duration_minutes: int | None = Field(None, gt=0, le=480)
    default_trainer_id: uuid.UUID | None = None
    is_active: bool | None = None


class ClassOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    gym_id: uuid.UUID
    name: str
    description: str | None
    default_capacity: int | None
    duration_minutes: int
    default_trainer_id: uuid.UUID | None
    is_active: bool


class ScheduleIn(BaseModel):
    class_id: uuid.UUID
    room_id: uuid.UUID | None = None
    trainer_id: uuid.UUID | None = None
    starts_at: datetime
    ends_at: datetime | None = None  # por defecto starts_at + duración de la clase
    capacity: int | None = Field(None, gt=0, le=2000)  # por defecto, aforo de la clase/sala

    @model_validator(mode="after")
    def _tz(self):
        if self.starts_at.tzinfo is None or (self.ends_at and self.ends_at.tzinfo is None):
            raise ValueError("Las fechas deben incluir zona horaria")
        return self


class ScheduleOut(BaseModel):
    id: uuid.UUID
    gym_id: uuid.UUID
    class_id: uuid.UUID
    room_id: uuid.UUID | None
    trainer_id: uuid.UUID | None
    starts_at: datetime
    ends_at: datetime
    capacity: int
    status: str
    booked_count: int
    waitlist_count: int


class BookingIn(BaseModel):
    member_id: uuid.UUID | None = None  # obligatorio si reserva el personal; el socio omite


class BookingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    schedule_id: uuid.UUID
    member_id: uuid.UUID
    status: str
    created_at: datetime
    cancelled_at: datetime | None


class AttendanceIn(BaseModel):
    member_id: uuid.UUID


class AttendanceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    schedule_id: uuid.UUID
    member_id: uuid.UUID
    checked_in_at: datetime


class ScheduleUpdate(BaseModel):
    """Cambios sobre una sesión futura. Para cambiar de profesor/sala/aforo/horario."""

    trainer_id: uuid.UUID | None = None
    room_id: uuid.UUID | None = None
    capacity: int | None = Field(None, gt=0, le=2000)
    starts_at: datetime | None = None
    ends_at: datetime | None = None

    @model_validator(mode="after")
    def _tz(self):
        for v in (self.starts_at, self.ends_at):
            if v is not None and v.tzinfo is None:
                raise ValueError("Las fechas deben incluir zona horaria")
        return self


class RecurringIn(BaseModel):
    class_id: uuid.UUID
    room_id: uuid.UUID | None = None
    trainer_id: uuid.UUID | None = None
    weekdays: list[int] = Field(min_length=1, max_length=7)  # 0 = lunes ... 6 = domingo
    start_date: date
    weeks: int = Field(gt=0, le=26)
    start_time: time  # hora local del gimnasio
    capacity: int | None = Field(None, gt=0, le=2000)

    @model_validator(mode="after")
    def _days(self):
        if any(d < 0 or d > 6 for d in self.weekdays) or len(set(self.weekdays)) != len(self.weekdays):
            raise ValueError("weekdays: valores únicos entre 0 (lunes) y 6 (domingo)")
        return self


class RecurringOut(BaseModel):
    series_id: uuid.UUID
    created: int
    sessions: list[ScheduleOut]


class ReassignIn(BaseModel):
    trainer_id: uuid.UUID | None  # None = dejar sin profesor
    from_date: date | None = None  # por defecto, desde hoy
