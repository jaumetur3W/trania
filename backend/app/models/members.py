import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    ARRAY,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base
from app.models.base import TimestampMixin, UUIDPrimaryKeyMixin
from app.models.user import User


def gym_fk() -> Mapped[uuid.UUID]:
    return mapped_column(ForeignKey("gyms.id", ondelete="RESTRICT"), nullable=False, index=True)


class Employee(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Empleado del gimnasio. Los entrenadores son empleados con is_trainer = true."""

    __tablename__ = "employees"
    __table_args__ = (
        Index(
            "uq_employees_gym_user",
            "gym_id",
            "user_id",
            unique=True,
            postgresql_where=text("deleted_at IS NULL AND user_id IS NOT NULL"),
        ),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    first_name: Mapped[str] = mapped_column(String(100), nullable=False)
    last_name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str | None] = mapped_column(String(254))
    phone: Mapped[str | None] = mapped_column(String(40))
    job_title: Mapped[str | None] = mapped_column(String(100))
    is_trainer: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    specialties: Mapped[list[str]] = mapped_column(
        ARRAY(String(60)), nullable=False, server_default=text("'{}'")
    )
    hired_at: Mapped[date | None] = mapped_column(Date)
    work_schedule: Mapped[list[dict[str, Any]] | None] = mapped_column(JSONB, nullable=True)
    fine_permissions: Mapped[dict[str, bool] | None] = mapped_column(JSONB, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    user: Mapped[User | None] = relationship(lazy="joined")


class Member(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Socio del gimnasio. Puede tener (user_id) o no cuenta de acceso."""

    __tablename__ = "members"
    __table_args__ = (
        CheckConstraint("status IN ('active','inactive')", name="status_valid"),
        CheckConstraint("sex IS NULL OR sex IN ('male','female')", name="sex_valid"),
        Index("ix_members_gym_status", "gym_id", "status"),
        Index(
            "uq_members_gym_user",
            "gym_id",
            "user_id",
            unique=True,
            postgresql_where=text("deleted_at IS NULL AND user_id IS NOT NULL"),
        ),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    trainer_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("employees.id", ondelete="SET NULL"), index=True
    )
    first_name: Mapped[str] = mapped_column(String(100), nullable=False)
    last_name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str | None] = mapped_column(String(254))
    phone: Mapped[str | None] = mapped_column(String(40))
    birth_date: Mapped[date | None] = mapped_column(Date)
    sex: Mapped[str | None] = mapped_column(String(10))
    photo_path: Mapped[str | None] = mapped_column(String(80))  # nombre de fichero en media_dir (nunca una URL)
    emergency_contact: Mapped[str | None] = mapped_column(String(300))
    notes: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(10), nullable=False, server_default="active")
    joined_at: Mapped[date] = mapped_column(Date, nullable=False, server_default=text("CURRENT_DATE"))
    left_at: Mapped[date | None] = mapped_column(Date)
    # Código opaco que se codifica en el QR de acceso; se puede rotar.
    access_code: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    user: Mapped[User | None] = relationship(lazy="joined")

    @property
    def has_photo(self) -> bool:
        return self.photo_path is not None
