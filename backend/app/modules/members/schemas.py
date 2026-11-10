import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

Sex = Literal["male", "female"]


class MemberBase(BaseModel):
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=150)
    email: EmailStr | None = None
    phone: str | None = Field(None, max_length=40)
    birth_date: date | None = None
    sex: Sex | None = None
    emergency_contact: str | None = Field(None, max_length=300)
    notes: str | None = Field(None, max_length=4000)
    trainer_id: uuid.UUID | None = None
    user_id: uuid.UUID | None = None


class MemberCreate(MemberBase):
    create_user: bool = False
    send_invitation: bool = False
    password: str | None = Field(None, min_length=12, max_length=128)
    plan_id: uuid.UUID | None = None
    plan_start_date: date | None = None


class MemberUpdate(BaseModel):
    first_name: str | None = Field(None, min_length=1, max_length=100)
    last_name: str | None = Field(None, min_length=1, max_length=150)
    email: EmailStr | None = None
    phone: str | None = Field(None, max_length=40)
    birth_date: date | None = None
    sex: Sex | None = None
    emergency_contact: str | None = Field(None, max_length=300)
    notes: str | None = Field(None, max_length=4000)
    trainer_id: uuid.UUID | None = None
    user_id: uuid.UUID | None = None
    status: Literal["active", "inactive"] | None = None


class MemberOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    gym_id: uuid.UUID
    user_id: uuid.UUID | None
    trainer_id: uuid.UUID | None
    first_name: str
    last_name: str
    email: str | None
    phone: str | None
    birth_date: date | None
    sex: str | None
    has_photo: bool = False
    emergency_contact: str | None
    notes: str | None
    status: str
    joined_at: date
    left_at: date | None
    created_at: datetime
    membership_id: uuid.UUID | None = None
    temporary_password: str | None = None
    invitation_url: str | None = None


class QrOut(BaseModel):
    access_code: str
