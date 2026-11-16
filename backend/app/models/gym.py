import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, Integer, String, func, text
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
        CheckConstraint("plan_tier IN ('free', 'solo', 'pro', 'elite', 'personal')", name="ck_gyms_plan_tier"),
        CheckConstraint("kind IN ('gym', 'personal')", name="ck_gyms_kind"),
    )

    # gym = centro real · personal = espacio de una persona que entrena sin gimnasio (un único socio, sin staff)
    kind: Mapped[str] = mapped_column(String(10), nullable=False, server_default="gym")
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

    # Suscripción SaaS a TranIA
    plan_tier: Mapped[str] = mapped_column(String(20), nullable=False, server_default="free")
    plan_status: Mapped[str] = mapped_column(String(20), nullable=False, server_default="active")
    plan_started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    plan_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    plan_price_cents: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    plan_cancel_at_period_end: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    plan_pending_downgrade: Mapped[str | None] = mapped_column(String(20))
    stripe_subscription_id: Mapped[str | None] = mapped_column(String(255))
    stripe_customer_id: Mapped[str | None] = mapped_column(String(255))

    settings: Mapped[dict[str, Any]] = mapped_column(
        JSONB, nullable=False, server_default=text("'{}'::jsonb")
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    # Decide el administrador del gimnasio: si los socios pueden pagar sus cuotas online (Stripe).
    online_payments_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    deactivated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    @property
    def admin_email(self) -> str:
        return f"admin@{self.slug}.trania"


class GymSaaSInvoice(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Facturas emitidas por TranIA al gimnasio por su suscripción SaaS (FREE, PRO, ELITE)."""

    __tablename__ = "gym_saas_invoices"
    __table_args__ = (Index("ix_gym_saas_invoices_gym_created", "gym_id", "created_at"),)

    gym_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("gyms.id", ondelete="CASCADE"), nullable=False, index=True)
    number: Mapped[str] = mapped_column(String(30), nullable=False)
    plan_tier: Mapped[str] = mapped_column(String(20), nullable=False)
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, server_default="EUR")
    status: Mapped[str] = mapped_column(String(20), nullable=False, server_default="paid")
    payment_method: Mapped[str] = mapped_column(String(30), nullable=False, server_default="card")
    reference: Mapped[str | None] = mapped_column(String(255))
    period_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    period_end: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class GymPlanHistory(UUIDPrimaryKeyMixin, Base):
    """Historial auditable de cambios de plan SaaS y promociones concedidas."""

    __tablename__ = "gym_plan_histories"
    __table_args__ = (Index("ix_gym_plan_histories_gym_created", "gym_id", "created_at"),)

    gym_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("gyms.id", ondelete="CASCADE"), nullable=False, index=True)
    from_tier: Mapped[str] = mapped_column(String(20), nullable=False)
    to_tier: Mapped[str] = mapped_column(String(20), nullable=False)
    changed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    reason: Mapped[str] = mapped_column(String(50), nullable=False)
    notes: Mapped[str | None] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


Index("uq_gyms_name_normalized", func.lower(func.btrim(Gym.name)), unique=True)
