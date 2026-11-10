from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.core import audit
from app.core.config import get_settings
from app.core.deps import CurrentUser, DbSession
from app.core.rate_limit import login_limiter
from app.core.security import (
    create_access_token,
    decode_access_token_claims,
    hash_password,
    revoke_jwt,
    verify_password,
)
from app.models import Role as RoleModel
from app.models import User
from app.modules.users.schemas import PASSWORD_MIN, UserOut, user_out

router = APIRouter(prefix="/auth", tags=["auth"])


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


@router.post("/login", response_model=Token)
def login(request: Request, form: Annotated[OAuth2PasswordRequestForm, Depends()], db: DbSession) -> Token:
    """Login local (AUTH_PROVIDER=local). Con Supabase el login lo hace Supabase Auth."""
    blocked_for = login_limiter.check_blocked(request, form.username)
    if blocked_for is not None:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Demasiados intentos de acceso. Inténtalo más tarde.",
            headers={"Retry-After": blocked_for},
        )

    user = db.scalar(
        select(User).where(func.lower(User.email) == form.username.lower(), User.deleted_at.is_(None))
    )
    ok = verify_password(form.password, user.password_hash if user else None)
    if not (ok and user and user.is_active and (user.gym is None or user.gym.is_active)):
        retry_after = login_limiter.record_failure(request, form.username)
        if retry_after is not None:
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS,
                "Demasiados intentos de acceso. Inténtalo más tarde.",
                headers={"Retry-After": retry_after},
            )
        audit.record(db, action="auth.login_failed", entity_type="user",
                     details={"reason": "invalid_credentials_or_inactive"})
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Credenciales no válidas")

    login_limiter.reset(request, form.username)
    user.last_login_at = datetime.now(UTC)
    audit.record(db, action="auth.login", entity_type="user", entity_id=user.id,
                 actor_user_id=user.id, gym_id=user.gym_id)
    db.commit()
    return Token(access_token=create_access_token(user.id))


class RegisterIn(BaseModel):
    email: str = Field(min_length=5, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(min_length=PASSWORD_MIN, max_length=128)
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=150)


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(body: RegisterIn, db: DbSession) -> UserOut:
    """Alta pública: crea un usuario MEMBER sin gimnasio. Para entrenar deberá unirse a uno (pago online)."""
    settings = get_settings()
    if settings.auth_provider != "local" or not settings.allow_self_registration:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "El registro público no está disponible")
    role_id = db.scalar(select(RoleModel.id).where(RoleModel.name == "MEMBER"))
    user = User(gym_id=None, role_id=role_id, email=body.email.lower(), password_hash=hash_password(body.password),
                first_name=body.first_name.strip(), last_name=body.last_name.strip())
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Ya existe una cuenta con ese email") from None
    audit.record(db, action="auth.register", entity_type="user", entity_id=user.id, actor_user_id=user.id)
    db.commit()
    db.refresh(user)
    return user_out(user)


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> UserOut:
    return user_out(user)


@router.post("/logout")
def logout(db: DbSession, user: CurrentUser, request: Request) -> dict[str, str]:
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.lower().startswith("bearer "):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Credenciales no válidas")
    token = auth_header.split(" ", 1)[1].strip()
    try:
        _, _, jti = decode_access_token_claims(token)
    except (ValueError, Exception):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Credenciales no válidas") from None
    revoke_jwt(jti)
    audit.record(db, action="auth.logout", entity_type="user", entity_id=user.id,
                 actor_user_id=user.id, gym_id=user.gym_id)
    db.commit()
    return {"status": "ok"}


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=PASSWORD_MIN, max_length=128)


@router.post("/change-password", response_model=Token)
def change_password(body: ChangePasswordIn, db: DbSession, user: CurrentUser) -> Token:
    """Cambia la contraseña propia. Cierra las demás sesiones y devuelve un token nuevo para esta."""
    if get_settings().auth_provider != "local":
        raise HTTPException(status.HTTP_409_CONFLICT, "Las contraseñas se gestionan en el proveedor de autenticación externo")
    if not verify_password(body.current_password, user.password_hash):
        audit.record(db, action="auth.change_password_failed", entity_type="user", entity_id=user.id,
                     actor_user_id=user.id, gym_id=user.gym_id)
        db.commit()
        raise HTTPException(status.HTTP_403_FORBIDDEN, "La contraseña actual no es correcta")
    if body.new_password == body.current_password:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "La nueva contraseña debe ser distinta")
    user.password_hash = hash_password(body.new_password)
    user.password_changed_at = datetime.now(UTC)
    audit.record(db, action="auth.change_password", entity_type="user", entity_id=user.id, actor_user_id=user.id, gym_id=user.gym_id)
    db.commit()
    return Token(access_token=create_access_token(user.id))
