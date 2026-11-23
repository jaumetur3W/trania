import uuid
from datetime import date, datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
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


class MembershipPlan(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "membership_plans"
    __table_args__ = (
        CheckConstraint("category IN ('access','classes','addon')", name="category_valid"),
        CheckConstraint("price_cents >= 0", name="price_nonneg"),
        CheckConstraint("duration_days > 0", name="duration_pos"),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str | None] = mapped_column(String(500))
    price_cents: Mapped[int] = mapped_column(BigInteger, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, server_default="EUR")
    duration_days: Mapped[int] = mapped_column(Integer, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    # access = acceso al gimnasio; classes = bono/suscripción de clases; addon = extra (entrenador personal, taquilla...).
    # Un socio puede tener a la vez una membresía de cada categoría.
    category: Mapped[str] = mapped_column(String(10), nullable=False, server_default="access")


class Membership(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Contratación de un plan por un socio. `status` guarda active/cancelled; la caducidad
    se deriva de end_date (ver app.modules.memberships.logic.effective_status)."""

    __tablename__ = "memberships"
    __table_args__ = (
        CheckConstraint("status IN ('active','cancelled')", name="status_valid"),
        CheckConstraint("end_date >= start_date", name="dates_valid"),
        Index("ix_memberships_member", "member_id", "end_date"),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    member_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("members.id", ondelete="RESTRICT"), nullable=False
    )
    plan_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("membership_plans.id", ondelete="RESTRICT"), nullable=False
    )
    renewed_from_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("memberships.id", ondelete="SET NULL")
    )
    category: Mapped[str] = mapped_column(String(10), nullable=False, server_default="access")
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    price_cents: Mapped[int] = mapped_column(BigInteger, nullable=False)  # precio congelado
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, server_default="active")
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancel_at_period_end: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))


class Payment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Registro de pago. NO se almacenan datos de tarjeta: `reference` es el id externo
    (pasarela, transferencia...) y `method` solo indica cómo se cobró."""

    __tablename__ = "payments"
    __table_args__ = (
        CheckConstraint("amount_cents > 0", name="amount_pos"),
        CheckConstraint("refunded_cents >= 0 AND refunded_cents <= amount_cents", name="refund_valid"),
        CheckConstraint("status IN ('pending','paid','failed')", name="status_valid"),
        CheckConstraint("method IN ('cash','card','transfer','other')", name="method_valid"),
        Index("ix_payments_gym_created", "gym_id", "created_at"),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    member_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("members.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    membership_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("memberships.id", ondelete="SET NULL")
    )
    amount_cents: Mapped[int] = mapped_column(BigInteger, nullable=False)
    refunded_cents: Mapped[int] = mapped_column(BigInteger, nullable=False, server_default="0")
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    method: Mapped[str] = mapped_column(String(10), nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, server_default="pending")
    reference: Mapped[str | None] = mapped_column(String(100))
    concept: Mapped[str | None] = mapped_column(String(200))
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Invoice(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "invoices"
    __table_args__ = (
        UniqueConstraint("gym_id", "number", name="uq_invoices_gym_number"),
        CheckConstraint("tax_rate_bp >= 0 AND tax_rate_bp <= 10000", name="tax_valid"),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    payment_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("payments.id", ondelete="RESTRICT"), nullable=False, unique=True
    )
    number: Mapped[str] = mapped_column(String(30), nullable=False)
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    total_cents: Mapped[int] = mapped_column(BigInteger, nullable=False)
    tax_rate_bp: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")  # puntos básicos
    customer_name: Mapped[str] = mapped_column(String(260), nullable=False)
    customer_tax_id: Mapped[str | None] = mapped_column(String(40))


class CheckoutSession(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Intento de compra online de una membresía. La membresía solo se crea cuando el proveedor
    confirma el pago (webhook firmado o, en desarrollo, el simulador)."""

    __tablename__ = "checkout_sessions"
    __table_args__ = (
        UniqueConstraint("provider", "provider_session_id", name="uq_checkout_provider_session"),
        CheckConstraint("status IN ('open','completed','expired','failed')", name="status_valid"),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id", ondelete="RESTRICT"), nullable=False, index=True)
    plan_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("membership_plans.id", ondelete="RESTRICT"), nullable=False)
    payment_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("payments.id", ondelete="RESTRICT"), nullable=False, unique=True)
    provider: Mapped[str] = mapped_column(String(20), nullable=False)
    provider_session_id: Mapped[str] = mapped_column(String(255), nullable=False)
    checkout_url: Mapped[str | None] = mapped_column(String(2000))
    status: Mapped[str] = mapped_column(String(10), nullable=False, server_default="open")
    membership_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("memberships.id", ondelete="SET NULL"))
    # Compra recurrente (Stripe Subscriptions): cada ciclo cobrado crea un pago y renueva la membresía.
    recurring: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="false")
    provider_subscription_id: Mapped[str | None] = mapped_column(String(255), index=True)


class BankTransaction(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Abono importado de un extracto bancario (CSV). `dedupe_key` evita importar dos veces el mismo movimiento.
    Solo se guardan abonos (importe > 0) y `matched_payment_id` enlaza con el pago que cubre."""

    __tablename__ = "bank_transactions"
    __table_args__ = (
        CheckConstraint("amount_cents > 0", name="amount_pos"),
        UniqueConstraint("gym_id", "dedupe_key", name="uq_bank_txn_dedupe"),
    )
    gym_id: Mapped[uuid.UUID] = gym_fk()
    txn_date: Mapped[date] = mapped_column(Date, nullable=False)
    amount_cents: Mapped[int] = mapped_column(BigInteger, nullable=False)
    concept: Mapped[str | None] = mapped_column(String(200))
    reference: Mapped[str | None] = mapped_column(String(100))
    dedupe_key: Mapped[str] = mapped_column(String(64), nullable=False)
    matched_payment_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("payments.id", ondelete="SET NULL"), unique=True
    )
