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
    plan_expires_at: datetime | None
    is_active: bool
    created_at: datetime
    updated_at: datetime


class PlanTierUpdate(BaseModel):
    plan_tier: str = Field(pattern=r"^(free|pro|elite)$")
    plan_expires_at: datetime | None = None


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
