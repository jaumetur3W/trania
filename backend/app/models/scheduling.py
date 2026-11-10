import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.models.base import TimestampMixin, UUIDPrimaryKeyMixin
from app.models.members import gym_fk


class GymClass(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Tipo de actividad colectiva (Spinning, Yoga...)."""

    __tablename__ = "classes"
    __table_args__ = (UniqueConstraint("gym_id", "name", name="uq_classes_gym_name"),)
    gym_id: Mapped[uuid.UUID] = gym_fk()
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str | None] = mapped_column(String(500))
    default_capacity: Mapped[int | None] = mapped_column(Integer)
    default_trainer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("employees.id", ondelete="SET NULL"))
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False, server_default="60")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))


class Schedule(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Sesión concreta de una clase (fecha/hora, sala, aforo)."""

    __tablename__ = "schedules"
    __table_args__ = (
        CheckConstraint("ends_at > starts_at", name="times_valid"),
        CheckConstraint("capacity > 0", name="capacity_pos"),
        CheckConstraint("status IN ('scheduled','cancelled')", name="status_valid"),
        Index("ix_schedules_gym_start", "gym_id", "starts_at"),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    class_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("classes.id", ondelete="RESTRICT"), nullable=False)
    room_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("rooms.id", ondelete="SET NULL"))
    trainer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("employees.id", ondelete="SET NULL"))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    capacity: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, server_default="scheduled")
    series_id: Mapped[uuid.UUID | None] = mapped_column(index=True)  # sesiones creadas juntas (recurrencia)


class Booking(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "bookings"
    __table_args__ = (
        CheckConstraint("status IN ('booked','waitlist','cancelled')", name="status_valid"),
        # Un socio solo puede tener una reserva viva por sesión.
        Index("uq_bookings_live", "schedule_id", "member_id", unique=True,
              postgresql_where=text("status IN ('booked','waitlist')")),
        Index("ix_bookings_schedule_status", "schedule_id", "status", "created_at"),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    schedule_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("schedules.id", ondelete="CASCADE"), nullable=False
    )
    member_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("members.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    status: Mapped[str] = mapped_column(String(10), nullable=False)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Attendance(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "attendance"
    __table_args__ = (UniqueConstraint("schedule_id", "member_id", name="uq_attendance_session_member"),)
    gym_id: Mapped[uuid.UUID] = gym_fk()
    schedule_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("schedules.id", ondelete="CASCADE"), nullable=False
    )
    member_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("members.id", ondelete="RESTRICT"), nullable=False
    )
    checked_in_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )
    recorded_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))


class AccessLog(UUIDPrimaryKeyMixin, Base):
    """Entradas/salidas del gimnasio (incluye intentos denegados)."""

    __tablename__ = "access_logs"
    __table_args__ = (
        CheckConstraint("direction IN ('in','out')", name="direction_valid"),
        CheckConstraint("result IN ('granted','denied')", name="result_valid"),
        Index("ix_access_logs_gym_created", "gym_id", "created_at"),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    member_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("members.id", ondelete="SET NULL"), index=True
    )
    direction: Mapped[str] = mapped_column(String(3), nullable=False)
    result: Mapped[str] = mapped_column(String(7), nullable=False)
    reason: Mapped[str | None] = mapped_column(String(60))
    method: Mapped[str] = mapped_column(String(10), nullable=False, server_default="qr")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )
