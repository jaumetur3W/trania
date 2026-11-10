import uuid
from typing import Any

from sqlalchemy import Boolean, ForeignKey, Index, String, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base
from app.models.base import TimestampMixin, UUIDPrimaryKeyMixin

DEFAULT_PRIMARY_COLOR = "#B7F529"
DEFAULT_SECONDARY_COLOR = "#27B5E8"
DEFAULT_ACCENT_COLOR = "#B7F529"
DEFAULT_BACKGROUND_COLOR = "#101418"
DEFAULT_SURFACE_COLOR = "#17232D"
DEFAULT_SURFACE_RAISED_COLOR = "#1E2D39"
DEFAULT_BORDER_COLOR = "#2A3A47"
DEFAULT_TEXT_PRIMARY_COLOR = "#F4F7F8"
DEFAULT_TEXT_SECONDARY_COLOR = "#87939C"
DEFAULT_BUTTON_COLOR = "#B7F529"
DEFAULT_BUTTON_TEXT_COLOR = "#101418"


class GymBranding(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Configuración de identidad visual White Label / Brand System por gimnasio."""

    __tablename__ = "gym_brandings"
    __table_args__ = (
        Index("uq_gym_brandings_gym_id", "gym_id", unique=True),
    )

    gym_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("gyms.id", ondelete="CASCADE"), nullable=False
    )

    # Identidad corporativa
    name: Mapped[str | None] = mapped_column(String(150))
    short_name: Mapped[str | None] = mapped_column(String(50))
    logo_url: Mapped[str | None] = mapped_column(String(255))
    logo_dark_url: Mapped[str | None] = mapped_column(String(255))
    logo_light_url: Mapped[str | None] = mapped_column(String(255))
    icon_url: Mapped[str | None] = mapped_column(String(255))
    welcome_image_url: Mapped[str | None] = mapped_column(String(255))
    welcome_title: Mapped[str | None] = mapped_column(String(150))
    welcome_subtitle: Mapped[str | None] = mapped_column(String(300))

    # Colores corporativos (design tokens)
    primary_color: Mapped[str] = mapped_column(String(20), nullable=False, server_default=DEFAULT_PRIMARY_COLOR)
    secondary_color: Mapped[str] = mapped_column(String(20), nullable=False, server_default=DEFAULT_SECONDARY_COLOR)
    accent_color: Mapped[str] = mapped_column(String(20), nullable=False, server_default=DEFAULT_ACCENT_COLOR)
    background_color: Mapped[str] = mapped_column(String(20), nullable=False, server_default=DEFAULT_BACKGROUND_COLOR)
    surface_color: Mapped[str] = mapped_column(String(20), nullable=False, server_default=DEFAULT_SURFACE_COLOR)
    surface_raised_color: Mapped[str] = mapped_column(String(20), nullable=False, server_default=DEFAULT_SURFACE_RAISED_COLOR)
    border_color: Mapped[str] = mapped_column(String(20), nullable=False, server_default=DEFAULT_BORDER_COLOR)
    text_primary_color: Mapped[str] = mapped_column(String(20), nullable=False, server_default=DEFAULT_TEXT_PRIMARY_COLOR)
    text_secondary_color: Mapped[str] = mapped_column(String(20), nullable=False, server_default=DEFAULT_TEXT_SECONDARY_COLOR)
    button_primary_color: Mapped[str] = mapped_column(String(20), nullable=False, server_default=DEFAULT_BUTTON_COLOR)
    button_primary_text_color: Mapped[str] = mapped_column(String(20), nullable=False, server_default=DEFAULT_BUTTON_TEXT_COLOR)

    # Estado de activación del branding personalizado
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    extra_settings: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )
