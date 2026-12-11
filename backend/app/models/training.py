import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    ARRAY,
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
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.models.base import TimestampMixin, UUIDPrimaryKeyMixin
from app.models.members import gym_fk


class MuscleGroup(Base):
    __tablename__ = "muscle_groups"
    code: Mapped[str] = mapped_column(String(30), primary_key=True)
    name: Mapped[str] = mapped_column(String(60), nullable=False)


class Exercise(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Ejercicio de la biblioteca. gym_id NULL = catálogo global; con valor = ejercicio propio del gimnasio.
    Con `owner_member_id` además es privado de ese socio (lo creó él): ver `modules/training/custom.py`."""

    __tablename__ = "exercises"
    __table_args__ = (
        CheckConstraint("exercise_type IN ('compound','isolation')", name="type_valid"),
        CheckConstraint("difficulty BETWEEN 1 AND 3", name="difficulty_valid"),
        CheckConstraint("reps_min > 0 AND reps_max >= reps_min", name="reps_valid"),
        CheckConstraint("sets_min > 0 AND sets_max >= sets_min", name="sets_valid"),
        Index("uq_exercises_global_slug", "slug", unique=True, postgresql_where=text("gym_id IS NULL")),
        Index("uq_exercises_gym_slug", "gym_id", "slug", unique=True, postgresql_where=text("gym_id IS NOT NULL")),
        CheckConstraint("review_status IN ('pending','approved','rejected')", name="review_status_valid"),
        Index("ix_exercises_primary", "primary_muscle"),
    )
    gym_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("gyms.id", ondelete="CASCADE"), index=True)
    owner_member_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("members.id", ondelete="CASCADE"), index=True)
    review_status: Mapped[str | None] = mapped_column(String(10))  # None = no lo propuso un socio
    slug: Mapped[str] = mapped_column(String(80), nullable=False)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    primary_muscle: Mapped[str] = mapped_column(ForeignKey("muscle_groups.code"), nullable=False)
    secondary_muscles: Mapped[list[str]] = mapped_column(ARRAY(String(30)), nullable=False, server_default=text("'{}'"))
    movement_pattern: Mapped[str] = mapped_column(String(50), nullable=False)
    exercise_type: Mapped[str] = mapped_column(String(10), nullable=False)
    equipment: Mapped[list[str]] = mapped_column(ARRAY(String(20)), nullable=False)
    difficulty: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    joint_stress: Mapped[list[str]] = mapped_column(ARRAY(String(20)), nullable=False, server_default=text("'{}'"))
    technique: Mapped[str | None] = mapped_column(Text)
    common_mistakes: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, server_default=text("'{}'"))
    sets_min: Mapped[int] = mapped_column(SmallInteger, nullable=False, server_default="2")
    sets_max: Mapped[int] = mapped_column(SmallInteger, nullable=False, server_default="4")
    reps_min: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    reps_max: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    rest_seconds: Mapped[int] = mapped_column(Integer, nullable=False)
    rir_recommended: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    # Ilustración e instrucciones en español (RepDB): se rellenan al sembrar el catálogo; los ejercicios propios no las tienen
    repdb_id: Mapped[str | None] = mapped_column(String(80))
    image_poses: Mapped[list[str]] = mapped_column(ARRAY(String(10)), nullable=False, server_default=text("'{}'"))
    instructions: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, server_default=text("'{}'"))
    tips: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, server_default=text("'{}'"))

    @property
    def is_custom(self) -> bool:
        """Creado por un socio y todavía privado."""
        return self.owner_member_id is not None


class SportProfile(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Perfil deportivo del socio. Contiene datos de salud (limitaciones, peso): requiere consentimiento explícito."""

    __tablename__ = "sport_profiles"
    __table_args__ = (
        CheckConstraint("goal IN ('hypertrophy','strength','fat_loss','reconditioning','maintenance')", name="goal_valid"),
        CheckConstraint("experience_level IN ('beginner','intermediate','advanced')", name="level_valid"),
        CheckConstraint("days_per_week BETWEEN 1 AND 7", name="days_valid"),
        CheckConstraint("session_minutes BETWEEN 15 AND 240", name="minutes_valid"),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id", ondelete="CASCADE"), nullable=False, unique=True)
    goal: Mapped[str] = mapped_column(String(20), nullable=False)
    experience_level: Mapped[str] = mapped_column(String(15), nullable=False)
    days_per_week: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    session_minutes: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    equipment: Mapped[list[str]] = mapped_column(ARRAY(String(20)), nullable=False)
    limitations: Mapped[list[str]] = mapped_column(ARRAY(String(20)), nullable=False, server_default=text("'{}'"))
    limitations_note: Mapped[str | None] = mapped_column(String(500))
    disliked_exercise_ids: Mapped[list[uuid.UUID]] = mapped_column(ARRAY(PGUUID(as_uuid=True)), nullable=False, server_default=text("'{}'"))
    preferred_exercise_ids: Mapped[list[uuid.UUID]] = mapped_column(ARRAY(PGUUID(as_uuid=True)), nullable=False, server_default=text("'{}'"))
    height_cm: Mapped[float | None] = mapped_column(Numeric(5, 1))
    weight_kg: Mapped[float | None] = mapped_column(Numeric(5, 1))
    sports_history: Mapped[str | None] = mapped_column(String(1000))
    health_data_consent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class WorkoutPlan(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "workout_plans"
    __table_args__ = (
        CheckConstraint("status IN ('active','archived')", name="status_valid"),
        Index("uq_workout_plans_one_active", "member_id", unique=True, postgresql_where=text("status = 'active'")),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    goal: Mapped[str] = mapped_column(String(20), nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, server_default="active")
    generator_version: Mapped[str] = mapped_column(String(30), nullable=False)
    params: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)       # instantánea de las entradas
    rationale: Mapped[list[Any]] = mapped_column(JSONB, nullable=False)         # decisiones explicadas
    warnings: Mapped[list[Any]] = mapped_column(JSONB, nullable=False)
    weekly_sets: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=text("now()"), nullable=False)


class WorkoutSession(UUIDPrimaryKeyMixin, Base):
    """Sesión planificada de una rutina (día de entrenamiento). En la Fase 4 registrará su ejecución."""

    __tablename__ = "workout_sessions"
    __table_args__ = (
        CheckConstraint("status IN ('planned','completed','skipped')", name="status_valid"),
        CheckConstraint("weekday IS NULL OR weekday BETWEEN 0 AND 6", name="weekday_valid"),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    plan_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workout_plans.id", ondelete="CASCADE"), nullable=False, index=True)
    day_index: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    weekday: Mapped[int | None] = mapped_column(SmallInteger)  # 0 = lunes … 6 = domingo; None = sin día fijo
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    focus: Mapped[list[str]] = mapped_column(ARRAY(String(30)), nullable=False)
    est_minutes: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, server_default="planned")
    performed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class WorkoutExercise(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "workout_exercises"
    gym_id: Mapped[uuid.UUID] = gym_fk()
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workout_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    exercise_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("exercises.id", ondelete="RESTRICT"), nullable=False)
    position: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    role: Mapped[str] = mapped_column(String(10), nullable=False)
    sets: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    reps_min: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    reps_max: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    rest_seconds: Mapped[int] = mapped_column(Integer, nullable=False)
    rir_target: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    justification: Mapped[str | None] = mapped_column(Text)
