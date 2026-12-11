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
    Text,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.models.base import TimestampMixin, UUIDPrimaryKeyMixin
from app.models.members import gym_fk

EQUIPMENT_CATEGORIES = "('machine','bench','barbell','dumbbell','pulley','accessory','other')"


class Room(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "rooms"
    __table_args__ = (
        CheckConstraint("capacity > 0", name="capacity_pos"),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    capacity: Mapped[int] = mapped_column(Integer, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))


class Equipment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "equipment"
    __table_args__ = (
        CheckConstraint(f"category IN {EQUIPMENT_CATEGORIES}", name="category_valid"),
        CheckConstraint("status IN ('available','out_of_order','maintenance')", name="status_valid"),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    room_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("rooms.id", ondelete="SET NULL"))
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    category: Mapped[str] = mapped_column(String(20), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, server_default="available")
    serial_number: Mapped[str | None] = mapped_column(String(80))
    brand: Mapped[str | None] = mapped_column(String(80))
    info_url: Mapped[str | None] = mapped_column(String(500))  # enlace del QR del fabricante (vídeos, instrucciones)
    notes: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))


Index("uq_rooms_gym_name_normalized", Room.gym_id, func.lower(func.btrim(Room.name)), unique=True)
Index("uq_equipment_gym_name_normalized", Equipment.gym_id, func.lower(func.btrim(Equipment.name)), unique=True)


class EquipmentEvent(UUIDPrimaryKeyMixin, Base):
    """Historial de averías y mantenimientos de un equipo."""

    __tablename__ = "equipment_events"
    __table_args__ = (CheckConstraint("kind IN ('breakdown','maintenance','repaired')", name="kind_valid"),)
    gym_id: Mapped[uuid.UUID] = gym_fk()
    equipment_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("equipment.id", ondelete="CASCADE"), nullable=False, index=True
    )
    kind: Mapped[str] = mapped_column(String(15), nullable=False)
    description: Mapped[str | None] = mapped_column(String(500))
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()"), nullable=False
    )
