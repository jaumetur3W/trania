import uuid
from datetime import date, datetime

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Index, Numeric, SmallInteger, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.models.base import UUIDPrimaryKeyMixin
from app.models.members import gym_fk


class BodyMeasurement(UUIDPrimaryKeyMixin, Base):
    """Medidas corporales del socio (dato de salud: exige el consentimiento del perfil deportivo).
    Una por socio y día; se corrige reenviando la misma fecha."""

    __tablename__ = "body_measurements"
    __table_args__ = (
        CheckConstraint("weight_kg IS NULL OR weight_kg BETWEEN 20 AND 400", name="weight_range"),
        CheckConstraint("body_fat_pct IS NULL OR body_fat_pct BETWEEN 2 AND 70", name="fat_range"),
        Index("uq_body_measurements_member_day", "member_id", "measured_on", unique=True),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id", ondelete="CASCADE"), nullable=False)
    measured_on: Mapped[date] = mapped_column(Date, nullable=False)
    weight_kg: Mapped[float | None] = mapped_column(Numeric(5, 1))
    body_fat_pct: Mapped[float | None] = mapped_column(Numeric(4, 1))  # medida real (báscula/plicómetro), no estimada
    waist_cm: Mapped[float | None] = mapped_column(Numeric(5, 1))
    hip_cm: Mapped[float | None] = mapped_column(Numeric(5, 1))
    neck_cm: Mapped[float | None] = mapped_column(Numeric(5, 1))
    chest_cm: Mapped[float | None] = mapped_column(Numeric(5, 1))
    arm_cm: Mapped[float | None] = mapped_column(Numeric(5, 1))
    thigh_cm: Mapped[float | None] = mapped_column(Numeric(5, 1))
    notes: Mapped[str | None] = mapped_column(String(300))
    recorded_by_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=text("now()"), nullable=False)


class RecoveryCheckin(UUIDPrimaryKeyMixin, Base):
    """Cuestionario diario de recuperación (sueño, agujetas, estrés, energía). Una por socio y día."""

    __tablename__ = "recovery_checkins"
    __table_args__ = (
        CheckConstraint("sleep_hours BETWEEN 0 AND 24", name="sleep_range"),
        CheckConstraint("sleep_quality BETWEEN 1 AND 5 AND soreness BETWEEN 1 AND 5 "
                        "AND stress BETWEEN 1 AND 5 AND energy BETWEEN 1 AND 5", name="scales_range"),
        CheckConstraint("resting_hr IS NULL OR resting_hr BETWEEN 25 AND 220", name="hr_range"),
        Index("uq_recovery_checkins_member_day", "member_id", "checkin_on", unique=True),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id", ondelete="CASCADE"), nullable=False)
    checkin_on: Mapped[date] = mapped_column(Date, nullable=False)
    sleep_hours: Mapped[float] = mapped_column(Numeric(3, 1), nullable=False)
    sleep_quality: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    soreness: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    stress: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    energy: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    resting_hr: Mapped[int | None] = mapped_column(SmallInteger)
    score: Mapped[int] = mapped_column(SmallInteger, nullable=False)  # readiness en el momento del registro
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=text("now()"), nullable=False)
