import uuid
from collections.abc import Callable
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.permissions import ROLE_PERMISSIONS, Permission, Role
from app.core.security import decode_access_token_claims, is_jwt_revoked
from app.models import User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")
DbSession = Annotated[Session, Depends(get_db)]

_UNAUTHORIZED = HTTPException(
    status.HTTP_401_UNAUTHORIZED,
    "Credenciales no válidas",
    headers={"WWW-Authenticate": "Bearer"},
)


def get_current_user(token: Annotated[str, Depends(oauth2_scheme)], db: DbSession) -> User:
    try:
        user_id, issued_at, jti, _ = decode_access_token_claims(token)
    except (jwt.PyJWTError, ValueError):
        raise _UNAUTHORIZED from None
    if is_jwt_revoked(db, jti):
        raise _UNAUTHORIZED  # token cerrado con logout
    user = db.get(User, user_id)
    if user is None or user.deleted_at is not None or not user.is_active:
        raise _UNAUTHORIZED
    if user.password_changed_at is not None and (issued_at or 0) < int(user.password_changed_at.timestamp()):
        raise _UNAUTHORIZED  # sesión anterior al cambio de contraseña
    if user.gym is not None and not user.gym.is_active:
        raise _UNAUTHORIZED  # gimnasio desactivado: ningún usuario del tenant puede operar
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def role_of(user: User) -> Role:
    return Role(user.role.name)


def has_permission(user: User, permission: Permission) -> bool:
    return permission in ROLE_PERMISSIONS[role_of(user)]


def require(*permissions: Permission) -> Callable[[User], User]:
    """Dependencia que exige TODOS los permisos indicados (se evalúa en backend)."""

    def checker(user: CurrentUser) -> User:
        if not all(has_permission(user, p) for p in permissions):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Permiso insuficiente")
        return user

    return checker


def is_superadmin(user: User) -> bool:
    return role_of(user) is Role.SUPERADMIN


def can_access_gym(user: User, gym_id: uuid.UUID | None) -> bool:
    """Regla central de multi-tenancy: SUPERADMIN ve todo; el resto solo su gimnasio."""
    return is_superadmin(user) or (user.gym_id is not None and user.gym_id == gym_id)
