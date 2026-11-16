import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

SLUG = r"^[a-z0-9]+(-[a-z0-9]+)*$"


class GymBase(BaseModel):
    legal_name: str | None = Field(None, max_length=200)
    tax_id: str | None = Field(None, max_length=40)
    email: EmailStr | None = None
    phone: str | None = Field(None, max_length=40)
    address: str | None = Field(None, max_length=300)
    city: str | None = Field(None, max_length=100)
    country: str | None = Field(None, min_length=2, max_length=2, pattern=r"^[A-Z]{2}$")
    timezone: str = Field("Europe/Madrid", max_length=64)
    currency: str = Field("EUR", pattern=r"^[A-Z]{3}$")
    settings: dict[str, Any] = Field(default_factory=dict)


class GymCreate(GymBase):
    name: str = Field(min_length=2, max_length=150)
    admin_password: str | None = Field(default=None, min_length=12, max_length=128)
    additional_rooms: int = Field(default=0, ge=0, le=100)
    pulleys: int = Field(default=0, ge=0, le=100)
    benches: int = Field(default=0, ge=0, le=100)
    barbells: int = Field(default=0, ge=0, le=100)
    dumbbells: int = Field(default=0, ge=0, le=100)
    machines: int = Field(default=0, ge=0, le=100)
    accessories: int = Field(default=0, ge=0, le=100)

    @field_validator("name")
    @classmethod
    def strip_name(cls, name: str) -> str:
        name = name.strip()
        if not name:
            raise ValueError("El nombre no puede estar vacío")
        return name


class GymUpdate(BaseModel):
    """Todos los campos opcionales. `slug` e `is_active` solo los puede cambiar SUPERADMIN."""

    name: str | None = Field(None, min_length=2, max_length=150)
    slug: str | None = Field(None, min_length=2, max_length=80, pattern=SLUG)
    legal_name: str | None = Field(None, max_length=200)
    tax_id: str | None = Field(None, max_length=40)
    email: EmailStr | None = None
    phone: str | None = Field(None, max_length=40)
    address: str | None = Field(None, max_length=300)
    city: str | None = Field(None, max_length=100)
    country: str | None = Field(None, pattern=r"^[A-Z]{2}$")
    timezone: str | None = Field(None, max_length=64)
    currency: str | None = Field(None, pattern=r"^[A-Z]{3}$")
    settings: dict[str, Any] | None = None
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def strip_name(cls, name: str | None) -> str | None:
        if name is None:
            return None
        name = name.strip()
        if not name:
            raise ValueError("El nombre no puede estar vacío")
        return name


class GymOut(GymBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    slug: str
    admin_email: str | None = None
    plan_tier: str
    plan_status: str = "active"
    plan_started_at: datetime | None = None
    plan_expires_at: datetime | None = None
    plan_price_cents: int = 0
    plan_cancel_at_period_end: bool = False
    plan_pending_downgrade: str | None = None
    is_active: bool
    online_payments_enabled: bool = False
    created_at: datetime
    updated_at: datetime


class OnlinePaymentsUpdate(BaseModel):
    enabled: bool


class PlanTierUpdate(BaseModel):
    plan_tier: str = Field(pattern=r"^(free|solo|pro|elite)$")
    plan_expires_at: datetime | None = None
    plan_status: str | None = Field(None, pattern=r"^(active|trial|past_due|cancelled)$")
    notes: str | None = Field(None, max_length=500)


class PlanUsageOut(BaseModel):
    gym_id: uuid.UUID
    gym_name: str
    plan_tier: str
    plan_name: str
    active_members: int
    max_members: int | None
    members_quota_reached: bool
    active_trainers: int
    max_trainers: int | None
    trainers_quota_reached: bool
    features: list[str]


class GymSaaSInvoiceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    gym_id: uuid.UUID
    number: str
    plan_tier: str
    amount_cents: int
    currency: str
    status: str
    payment_method: str
    reference: str | None
    period_start: datetime
    period_end: datetime
    paid_at: datetime | None
    created_at: datetime


class GymPlanHistoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    gym_id: uuid.UUID
    from_tier: str
    to_tier: str
    changed_by_user_id: uuid.UUID | None
    reason: str
    notes: str | None
    created_at: datetime


class GymSubscriptionDetailOut(BaseModel):
    gym_id: uuid.UUID
    gym_name: str
    plan_tier: str
    plan_name: str
    plan_status: str
    price_cents: int
    currency: str
    billing_period: str
    plan_started_at: datetime | None
    plan_expires_at: datetime | None
    plan_cancel_at_period_end: bool
    plan_pending_downgrade: str | None
    active_members: int
    max_members: int | None
    members_quota_reached: bool
    active_trainers: int
    max_trainers: int | None
    trainers_quota_reached: bool
    features: list[str]
    description: str
    invoices: list[GymSaaSInvoiceOut]
    history: list[GymPlanHistoryOut]
    available_plans: dict[str, Any]


class SaaSCheckoutIn(BaseModel):
    target_tier: str = Field(pattern=r"^(pro|elite)$")


class SaaSCheckoutOut(BaseModel):
    id: uuid.UUID
    checkout_url: str
    target_tier: str
    amount_cents: int
    currency: str
    simulated: bool
    status: str


class SaaSDowngradeIn(BaseModel):
    target_tier: str = Field(pattern=r"^(free|pro)$")
