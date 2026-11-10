import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Category = Literal["access", "classes", "addon"]


class PlanCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str | None = Field(None, max_length=500)
    price_cents: int = Field(ge=0, le=10_000_000)
    currency: str = Field("EUR", pattern=r"^[A-Z]{3}$")
    duration_days: int = Field(gt=0, le=3660)
    category: Category = "access"


class PlanUpdate(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=100)
    description: str | None = Field(None, max_length=500)
    price_cents: int | None = Field(None, ge=0, le=10_000_000)
    duration_days: int | None = Field(None, gt=0, le=3660)
    is_active: bool | None = None


class PlanOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    gym_id: uuid.UUID
    name: str
    description: str | None
    price_cents: int
    currency: str
    duration_days: int
    category: str
    is_active: bool
