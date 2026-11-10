import uuid
from datetime import date
from typing import Any

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class ShiftSchedule(BaseModel):
    day: int = Field(ge=0, le=6, description="0=Lunes, 6=Domingo")
    name: str | None = None
    enabled: bool = True
    start_time: str = Field("08:00", description="HH:MM", pattern=r"^\d{2}:\d{2}$")
    end_time: str = Field("16:00", description="HH:MM", pattern=r"^\d{2}:\d{2}$")


class FinePermissions(BaseModel):
    can_manage_classes: bool = False
    can_manage_members: bool = False
    can_view_reports: bool = False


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
    create_user: bool = False
    password: str | None = Field(default=None, min_length=12, max_length=128)
    send_invitation: bool = False
    work_schedule: list[ShiftSchedule] | None = None
    fine_permissions: FinePermissions | dict[str, Any] | None = None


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
    work_schedule: list[ShiftSchedule] | None = None
    fine_permissions: FinePermissions | dict[str, Any] | None = None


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
    work_schedule: list[ShiftSchedule] | None = None
    fine_permissions: FinePermissions | dict[str, Any] | None = None
    temporary_password: str | None = None
    invitation_url: str | None = None
