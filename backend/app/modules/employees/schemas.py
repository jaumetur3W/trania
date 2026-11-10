import uuid
from datetime import date

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class EmployeeCreate(BaseModel):
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=150)
    email: EmailStr | None = None
    phone: str | None = Field(None, max_length=40)
    job_title: str | None = Field(None, max_length=100)
    is_trainer: bool = False
    specialties: list[str] = Field(default_factory=list, max_length=20)
    hired_at: date | None = None
    user_id: uuid.UUID | None = None


class EmployeeUpdate(BaseModel):
    first_name: str | None = Field(None, min_length=1, max_length=100)
    last_name: str | None = Field(None, min_length=1, max_length=150)
    email: EmailStr | None = None
    phone: str | None = Field(None, max_length=40)
    job_title: str | None = Field(None, max_length=100)
    is_trainer: bool | None = None
    specialties: list[str] | None = Field(None, max_length=20)
    hired_at: date | None = None
    user_id: uuid.UUID | None = None
    is_active: bool | None = None


class EmployeeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    gym_id: uuid.UUID
    user_id: uuid.UUID | None
    first_name: str
    last_name: str
    email: str | None
    phone: str | None
    job_title: str | None
    is_trainer: bool
    specialties: list[str]
    hired_at: date | None
    is_active: bool
