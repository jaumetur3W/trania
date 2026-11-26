import uuid
from datetime import datetime

from pydantic import BaseModel, EmailStr, Field, field_validator

from app.core.permissions import Role
from app.models import User

PASSWORD_MIN = 12


class UserCreate(BaseModel):
    email: EmailStr
    password: str | None = Field(default=None, min_length=PASSWORD_MIN, max_length=128)
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=150)
    phone: str | None = Field(None, max_length=40)
    role: Role
    gym_id: uuid.UUID | None = None  # obligatorio para SUPERADMIN creando no-superadmins
    send_invitation: bool = False


class UserUpdate(BaseModel):
    first_name: str | None = Field(None, min_length=1, max_length=100)
    last_name: str | None = Field(None, min_length=1, max_length=150)
    phone: str | None = Field(None, max_length=40)
    role: Role | None = None
    is_active: bool | None = None
    password: str | None = Field(None, min_length=PASSWORD_MIN, max_length=128)


class UserOut(BaseModel):
    id: uuid.UUID
    gym_id: uuid.UUID | None
    gym_name: str | None = None
    email: str  # ya validado al entrar; no se revalida en la salida
    first_name: str
    last_name: str
    phone: str | None
    role: Role
    permissions: list[str] = []
    is_active: bool
    has_photo: bool = False
    created_at: datetime
    gym_plan_tier: str | None = None
    gym_plan_features: list[str] = []
    member_id: uuid.UUID | None = None
    employee_id: uuid.UUID | None = None
    is_member: bool = False
    is_employee: bool = False
    employee_job_title: str | None = None
    account_status: str = "active"
    # personal = entrena por su cuenta sin gimnasio · gym = socio/empleado de un gimnasio · None = aún sin espacio
    account_type: str | None = None
    invitation_pending: bool = False
    invitation_token: str | None = None


class UserLookupOut(BaseModel):
    id: uuid.UUID
    email: str
    first_name: str
    last_name: str
    phone: str | None = None
    role: str
    gym_id: uuid.UUID | None = None
    gym_name: str | None = None
    can_link: bool
    link_status: str  # "available", "already_member", "already_employee", "superadmin_reserved"


class InvitationAcceptIn(BaseModel):
    token: str = Field(min_length=8, max_length=120)
    password: str = Field(min_length=PASSWORD_MIN, max_length=128)
    accept_terms: bool = Field(False, validate_default=True)   # sin aceptar (o sin enviar) = 422
    terms_version: str | None = Field(None, max_length=20)

    @field_validator("accept_terms")
    @classmethod
    def _accepted(cls, v: bool) -> bool:
        if not v:
            raise ValueError("Debes aceptar los términos y condiciones y la política de privacidad")
        return v


class InvitationValidateOut(BaseModel):
    valid: bool
    email: str
    first_name: str
    last_name: str
    gym_name: str | None = None


class InvitationResendOut(BaseModel):
    invitation_token: str
    invitation_url: str
    sent_at: datetime


class ResetPasswordIn(BaseModel):
    new_password: str | None = Field(None, min_length=PASSWORD_MIN, max_length=128)  # vacío = generar una temporal


class ResetPasswordOut(BaseModel):
    temporary_password: str | None = None  # solo si se generó; se muestra una única vez


def user_out(
    user: User,
    member_id: uuid.UUID | None = None,
    employee_id: uuid.UUID | None = None,
    is_member: bool | None = None,
    is_employee: bool | None = None,
    employee_job_title: str | None = None,
) -> UserOut:
    from app.core.permissions import ROLE_PERMISSIONS
    from app.core.plans_config import get_plan_definition

    role = Role(user.role.name)
    tier = user.gym.plan_tier if user.gym else None
    features = get_plan_definition(tier).features if tier else []

    status_str = getattr(user, "account_status", "active")
    is_pending = getattr(user, "invitation_pending", False)

    return UserOut(
        id=user.id,
        gym_id=user.gym_id,
        gym_name=user.gym.name if user.gym else None,
        email=user.email,
        first_name=user.first_name,
        last_name=user.last_name,
        phone=user.phone,
        role=role,
        permissions=sorted(p.value for p in ROLE_PERMISSIONS[role]),
        is_active=user.is_active,
        has_photo=user.avatar_path is not None,
        created_at=user.created_at,
        gym_plan_tier=tier,
        gym_plan_features=features,
        member_id=member_id,
        employee_id=employee_id,
        is_member=bool(is_member or member_id),
        is_employee=bool(is_employee or employee_id),
        employee_job_title=employee_job_title,
        account_status=status_str,
        account_type=(user.gym.kind if user.gym else None),
        invitation_pending=is_pending,
        invitation_token=user.invitation_token if is_pending else None,
    )
