from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, CheckConstraint, DateTime, Index, String, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.models.base import TimestampMixin, UUIDPrimaryKeyMixin


class Gym(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Tenant. Todo dato de negocio cuelga (directa o indirectamente) de un gimnasio."""

    __tablename__ = "gyms"
    __table_args__ = (
        CheckConstraint("slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'", name="slug_format"),
        CheckConstraint("char_length(currency) = 3", name="currency_iso"),
        CheckConstraint("plan_tier IN ('free', 'pro', 'elite')", name="ck_gyms_plan_tier"),
    )

    name: Mapped[str] = mapped_column(String(150), nullable=False)
    slug: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    legal_name: Mapped[str | None] = mapped_column(String(200))
    tax_id: Mapped[str | None] = mapped_column(String(40))
    email: Mapped[str | None] = mapped_column(String(254))
    phone: Mapped[str | None] = mapped_column(String(40))
    address: Mapped[str | None] = mapped_column(String(300))
    city: Mapped[str | None] = mapped_column(String(100))
    country: Mapped[str | None] = mapped_column(String(2))
    timezone: Mapped[str] = mapped_column(String(64), nullable=False, server_default="Europe/Madrid")
    currency: Mapped[str] = mapped_column(String(3), nullable=False, server_default="EUR")
    plan_tier: Mapped[str] = mapped_column(String(20), nullable=False, server_default="free")
    plan_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    settings: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    deactivated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    @property
    def admin_email(self) -> str:
        return f"admin@{self.slug}.trania"


Index("uq_gyms_name_normalized", func.lower(func.btrim(Gym.name)), unique=True)
