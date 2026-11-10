import uuid
from datetime import date, datetime

from pydantic import BaseModel
from pydantic import Field as F


class MembershipCreate(BaseModel):
    member_id: uuid.UUID
    plan_id: uuid.UUID
    start_date: date | None = None  # por defecto hoy


class MembershipOut(BaseModel):
    id: uuid.UUID
    gym_id: uuid.UUID
    member_id: uuid.UUID
    plan_id: uuid.UUID
    renewed_from_id: uuid.UUID | None
    category: str
    start_date: date
    end_date: date
    price_cents: int
    currency: str
    cancel_at_period_end: bool
    status: str = F(description="active | upcoming | cancelling | expired | cancelled (derivado)")
    cancelled_at: datetime | None
