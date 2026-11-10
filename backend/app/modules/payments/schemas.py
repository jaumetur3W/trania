import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Method = Literal["cash", "card", "transfer", "other"]


class PaymentCreate(BaseModel):
    member_id: uuid.UUID
    membership_id: uuid.UUID | None = None
    amount_cents: int | None = Field(None, gt=0, le=100_000_000)  # por defecto, precio de la membresía
    method: Method
    reference: str | None = Field(None, max_length=100)  # id externo; NUNCA datos de tarjeta
    concept: str | None = Field(None, max_length=200)
    mark_paid: bool = True


class RefundIn(BaseModel):
    amount_cents: int | None = Field(None, gt=0)  # None = devolución del importe restante


class InvoiceIn(BaseModel):
    tax_rate_bp: int = Field(0, ge=0, le=10000, description="IVA en puntos básicos (2100 = 21%)")
    customer_tax_id: str | None = Field(None, max_length=40)


class PaymentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    gym_id: uuid.UUID
    member_id: uuid.UUID
    membership_id: uuid.UUID | None
    amount_cents: int
    refunded_cents: int
    currency: str
    method: str
    status: str
    reference: str | None
    concept: str | None
    paid_at: datetime | None
    created_at: datetime


class InvoiceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    payment_id: uuid.UUID
    number: str
    issued_at: datetime
    total_cents: int
    tax_rate_bp: int
    customer_name: str
    customer_tax_id: str | None


class InvoiceDetailOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    gym_id: uuid.UUID
    gym_name: str
    gym_legal_name: str | None = None
    gym_tax_id: str | None = None
    gym_address: str | None = None
    gym_city: str | None = None
    gym_country: str | None = None
    gym_email: str | None = None
    gym_phone: str | None = None
    payment_id: uuid.UUID
    number: str
    issued_at: datetime
    customer_name: str
    customer_tax_id: str | None = None
    customer_email: str | None = None
    concept: str
    currency: str
    subtotal_cents: int
    tax_rate_bp: int
    tax_cents: int
    total_cents: int
    payment_method: str
    paid_at: datetime | None = None


class RevenueOut(BaseModel):
    date_from: str
    date_to: str
    currency_note: str = "Importes en céntimos; se suman pagos de cualquier moneda del gimnasio"
    paid_cents: int
    refunded_cents: int
    net_cents: int
    pending_cents: int
    by_method: dict[str, int]
    payments_count: int
