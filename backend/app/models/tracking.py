import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.models.base import UUIDPrimaryKeyMixin
from app.models.members import gym_fk


def _now():
    return text("now()")


class WorkoutLog(UUIDPrimaryKeyMixin, Base):
    """Ejecución real de una sesión planificada (una sesión de plan puede ejecutarse muchas veces)."""

    __tablename__ = "workout_logs"
    __table_args__ = (
        CheckConstraint("status IN ('in_progress','completed','abandoned')", name="status_valid"),
        CheckConstraint("feeling IS NULL OR feeling BETWEEN 1 AND 5", name="feeling_valid"),
        CheckConstraint("source IN ('app','free','import')", name="source_valid"),
        Index("uq_workout_logs_external_key", "member_id", "external_key", unique=True,
              postgresql_where=text("external_key IS NOT NULL")),
        Index("uq_workout_logs_one_open", "member_id", unique=True, postgresql_where=text("status = 'in_progress'")),
        Index("ix_workout_logs_member_finished", "member_id", "finished_at"),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id", ondelete="CASCADE"), nullable=False)
    plan_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("workout_plans.id", ondelete="SET NULL"))
    session_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("workout_sessions.id", ondelete="SET NULL"))
    session_name: Mapped[str] = mapped_column(String(80), nullable=False)
    status: Mapped[str] = mapped_column(String(12), nullable=False, server_default="in_progress")
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=_now(), nullable=False)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    feeling: Mapped[int | None] = mapped_column(SmallInteger)
    notes: Mapped[str | None] = mapped_column(String(1000))
    # app = sesión de una rutina pautada · free = entrenamiento libre · import = histórico importado (CSV)
    source: Mapped[str] = mapped_column(String(10), nullable=False, server_default="app")
    external_key: Mapped[str | None] = mapped_column(String(64))  # idempotencia de la importación


class ExerciseLog(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "exercise_logs"
    gym_id: Mapped[uuid.UUID] = gym_fk()
    workout_log_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workout_logs.id", ondelete="CASCADE"), nullable=False, index=True)
    workout_exercise_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("workout_exercises.id", ondelete="SET NULL"))
    exercise_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("exercises.id", ondelete="RESTRICT"), nullable=False, index=True)
    substituted_for_exercise_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("exercises.id", ondelete="SET NULL"))
    position: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    # Instantánea de lo previsto (el plan puede cambiar después; la evaluación usa esto)
    target_sets: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    reps_min: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    reps_max: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    rest_seconds: Mapped[int] = mapped_column(Integer, nullable=False)
    rir_target: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    notes: Mapped[str | None] = mapped_column(String(500))


class SetLog(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "sets"
    __table_args__ = (
        CheckConstraint("reps BETWEEN 1 AND 100", name="reps_valid"),
        CheckConstraint("weight_kg >= 0 AND weight_kg <= 1000", name="weight_valid"),
        CheckConstraint("rir IS NULL OR rir BETWEEN 0 AND 10", name="rir_valid"),
        CheckConstraint("rpe IS NULL OR (rpe >= 1 AND rpe <= 10)", name="rpe_valid"),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    exercise_log_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("exercise_logs.id", ondelete="CASCADE"), nullable=False, index=True)
    set_number: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    reps: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    weight_kg: Mapped[float] = mapped_column(Numeric(6, 2), nullable=False)
    rir: Mapped[int | None] = mapped_column(SmallInteger)
    rpe: Mapped[float | None] = mapped_column(Numeric(3, 1))
    is_warmup: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    completed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=_now(), nullable=False)


class PersonalRecord(UUIDPrimaryKeyMixin, Base):
    """Cada vez que se bate una marca se añade una fila (queda el historial; la vigente es el máximo)."""

    __tablename__ = "personal_records"
    __table_args__ = (
        CheckConstraint("kind IN ('max_weight','est_1rm','max_reps')", name="kind_valid"),
        Index("ix_personal_records_lookup", "member_id", "exercise_id", "kind", "value"),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id", ondelete="CASCADE"), nullable=False)
    exercise_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("exercises.id", ondelete="CASCADE"), nullable=False)
    kind: Mapped[str] = mapped_column(String(12), nullable=False)
    value: Mapped[float] = mapped_column(Numeric(8, 2), nullable=False)
    reps: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    weight_kg: Mapped[float] = mapped_column(Numeric(6, 2), nullable=False)
    set_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("sets.id", ondelete="SET NULL"))
    achieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=_now(), nullable=False)


class Recommendation(UUIDPrimaryKeyMixin, Base):
    """Propuesta explicada del motor de progresión. Solo se aplica si la persona o su entrenador la acepta."""

    __tablename__ = "recommendations"
    __table_args__ = (
        CheckConstraint("status IN ('pending','applied','dismissed','superseded')", name="status_valid"),
        CheckConstraint("confidence IN ('low','medium','high')", name="confidence_valid"),
        Index("ix_recommendations_member_status", "member_id", "status", "created_at"),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id", ondelete="CASCADE"), nullable=False)
    exercise_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("exercises.id", ondelete="CASCADE"))
    workout_log_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("workout_logs.id", ondelete="SET NULL"))
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    reasons: Mapped[list[Any]] = mapped_column(JSONB, nullable=False)
    confidence: Mapped[str] = mapped_column(String(8), nullable=False)
    details: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)   # from_kg, to_kg, target_reps, set_delta, engine
    status: Mapped[str] = mapped_column(String(12), nullable=False, server_default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=_now(), nullable=False)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    resolved_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
