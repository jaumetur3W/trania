import uuid
from datetime import datetime

from pydantic import BaseModel, EmailStr, Field

from app.core.permissions import Role
from app.models import User

PASSWORD_MIN = 12


class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=PASSWORD_MIN, max_length=128)
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=150)
    phone: str | None = Field(None, max_length=40)
    role: Role
    gym_id: uuid.UUID | None = None  # obligatorio para SUPERADMIN creando no-superadmins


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


class ResetPasswordIn(BaseModel):
    new_password: str | None = Field(None, min_length=PASSWORD_MIN, max_length=128)  # vacío = generar una temporal


class ResetPasswordOut(BaseModel):
    temporary_password: str | None = None  # solo si se generó; se muestra una única vez


def user_out(user: User) -> UserOut:
    from app.core.permissions import ROLE_PERMISSIONS
    from app.core.plans_config import get_plan_definition

    role = Role(user.role.name)
    tier = user.gym.plan_tier if user.gym else None
    features = get_plan_definition(tier).features if tier else []
    return UserOut(
        id=user.id, gym_id=user.gym_id, gym_name=user.gym.name if user.gym else None, email=user.email, first_name=user.first_name,
        last_name=user.last_name, phone=user.phone, role=role,
        permissions=sorted(p.value for p in ROLE_PERMISSIONS[role]),
        is_active=user.is_active, has_photo=user.avatar_path is not None, created_at=user.created_at,
        gym_plan_tier=tier, gym_plan_features=features,
    )
