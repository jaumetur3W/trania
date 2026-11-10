import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, EmailStr, Field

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
    slug: str = Field(min_length=2, max_length=80, pattern=SLUG)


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


class GymOut(GymBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    slug: str
    is_active: bool
    created_at: datetime
    updated_at: datetime
