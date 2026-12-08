import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal

import jwt
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError

from app.core import audit
from app.core.config import get_settings
from app.core.deps import CurrentUser, DbSession
from app.core.email import is_smtp_configured, send_password_changed_email, send_password_reset_email
from app.core.legal import LEGAL_VERSION
from app.core.rate_limit import LoginRateLimiter, login_limiter
from app.core.security import (
    create_access_token,
    decode_access_token_claims,
    hash_password,
    revoke_jwt,
    verify_password,
)
from app.core.sessions import (
    create_user_session,
    revoke_all_user_sessions,
    revoke_user_session,
    rotate_user_session,
)
from app.models import PasswordResetToken, User
from app.models import Role as RoleModel
from app.modules.users.schemas import (
    PASSWORD_MIN,
    InvitationAcceptIn,
    InvitationValidateOut,
    UserOut,
    user_out,
)

router = APIRouter(prefix="/auth", tags=["auth"])
reset_limiter = LoginRateLimiter()


def _hash_reset_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    refresh_token: str | None = None
    expires_in: int = 3600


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

    # Creación de sesión persistente con Refresh Token (soporta hasta 365 días)
    client_host = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent")
    raw_refresh, _ = create_user_session(db, user.id, user_agent=user_agent, ip_address=client_host)

    audit.record(db, action="auth.login", entity_type="user", entity_id=user.id,
                 actor_user_id=user.id, gym_id=user.gym_id)
    db.commit()
    s = get_settings()
    return Token(
        access_token=create_access_token(user.id),
        refresh_token=raw_refresh,
        expires_in=s.access_token_minutes * 60,
    )


class RefreshIn(BaseModel):
    refresh_token: str


@router.post("/refresh", response_model=Token)
def refresh(body: RefreshIn, request: Request, db: DbSession) -> Token:
    """Renueva automáticamente el token de acceso mediante un refresh token rotado."""
    client_host = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent")
    new_refresh_token, session = rotate_user_session(
        db,
        body.refresh_token,
        user_agent=user_agent,
        ip_address=client_host,
    )
    user = session.user
    if not (user and user.is_active and (user.gym is None or user.gym.is_active)):
        session.revoked_at = datetime.now(UTC)
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Usuario o gimnasio inactivo")

    audit.record(db, action="auth.session_refreshed", entity_type="user", entity_id=user.id,
                 actor_user_id=user.id, gym_id=user.gym_id)
    db.commit()
    s = get_settings()
    return Token(
        access_token=create_access_token(user.id),
        refresh_token=new_refresh_token,
        expires_in=s.access_token_minutes * 60,
    )


class RegisterIn(BaseModel):
    email: str = Field(min_length=5, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(min_length=PASSWORD_MIN, max_length=128)
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=150)
    # gym = se unirá a un gimnasio (pago online) · independent = entrena por su cuenta, sin gimnasio
    account_type: Literal["gym", "independent"] = "gym"
    # Obligatorio: términos y condiciones + política de privacidad (se guarda fecha y versión)
    accept_terms: bool = Field(False, validate_default=True)   # sin aceptar (o sin enviar) = 422
    terms_version: str | None = Field(None, max_length=20)

    @field_validator("accept_terms")
    @classmethod
    def _accepted(cls, v: bool) -> bool:
        if not v:
            raise ValueError("Debes aceptar los términos y condiciones y la política de privacidad")
        return v


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(body: RegisterIn, db: DbSession) -> UserOut:
    """Alta pública: crea un usuario MEMBER. Con account_type=independent entrena ya, sin gimnasio (espacio personal);
    con gym (por defecto) queda sin gimnasio hasta unirse a uno (pago online)."""
    settings = get_settings()
    if settings.auth_provider != "local" or not settings.allow_self_registration:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "El registro público no está disponible")
    role_id = db.scalar(select(RoleModel.id).where(RoleModel.name == "MEMBER"))
    user = User(gym_id=None, role_id=role_id, email=body.email.lower(), password_hash=hash_password(body.password),
                first_name=body.first_name.strip(), last_name=body.last_name.strip(),
                terms_accepted_at=datetime.now(UTC), terms_version=body.terms_version or LEGAL_VERSION)
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Ya existe una cuenta con ese email") from None
    audit.record(db, action="auth.register", entity_type="user", entity_id=user.id, actor_user_id=user.id)
    if body.account_type == "independent":
        from app.modules.personal.service import provision_personal_space

        provision_personal_space(db, user)
    db.commit()
    db.refresh(user)
    return user_out(user)


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> UserOut:
    return user_out(user)


class LogoutIn(BaseModel):
    refresh_token: str | None = None


@router.post("/logout")
def logout(db: DbSession, user: CurrentUser, request: Request, body: LogoutIn | None = None) -> dict[str, str]:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.lower().startswith("bearer "):
        token = auth_header.split(" ", 1)[1].strip()
        try:
            _, _, jti, exp = decode_access_token_claims(token)
            revoke_jwt(db, jti, exp)
        except jwt.PyJWTError:
            pass

    if body and body.refresh_token:
        revoke_user_session(db, body.refresh_token)

    audit.record(db, action="auth.logout", entity_type="user", entity_id=user.id,
                 actor_user_id=user.id, gym_id=user.gym_id)
    db.commit()
    return {"status": "ok"}


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=PASSWORD_MIN, max_length=128)


@router.post("/change-password", response_model=Token)
def change_password(body: ChangePasswordIn, db: DbSession, user: CurrentUser, request: Request, background: BackgroundTasks) -> Token:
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

    # Invalida todas las sesiones previas
    revoke_all_user_sessions(db, user.id)

    # Crea nueva sesión persistente para este cliente
    raw_refresh, _ = create_user_session(
        db,
        user.id,
        user_agent=request.headers.get("user-agent"),
        ip_address=request.client.host if request.client else None,
    )

    audit.record(db, action="auth.change_password", entity_type="user", entity_id=user.id, actor_user_id=user.id, gym_id=user.gym_id)
    db.commit()
    if is_smtp_configured():
        background.add_task(send_password_changed_email, user.email, user.first_name)   # tras responder: SMTP no bloquea la petición
    s = get_settings()
    return Token(
        access_token=create_access_token(user.id),
        refresh_token=raw_refresh,
        expires_in=s.access_token_minutes * 60,
    )


@router.get("/invitations/validate", response_model=InvitationValidateOut)
def validate_invitation(token: str, db: DbSession) -> InvitationValidateOut:
    """Valida un token de invitación y devuelve los datos del usuario destinatario."""
    user = db.scalar(
        select(User).where(
            User.invitation_token == token,
            User.deleted_at.is_(None),
        )
    )
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invitación no válida")
    if user.invitation_accepted_at is not None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Esta invitación ya fue aceptada previamente")
    if not user.is_active:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Esta cuenta ha sido desactivada")

    return InvitationValidateOut(
        valid=True,
        email=user.email,
        first_name=user.first_name,
        last_name=user.last_name,
        gym_name=user.gym.name if user.gym else None,
    )


@router.post("/invitations/accept", response_model=Token)
def accept_invitation(body: InvitationAcceptIn, request: Request, db: DbSession) -> Token:
    """Acepta una invitación pendiente, fija la contraseña, activa la cuenta e inicia sesión."""
    user = db.scalar(
        select(User).where(
            User.invitation_token == body.token,
            User.deleted_at.is_(None),
        )
    )
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invitación no válida")
    if user.invitation_accepted_at is not None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Esta invitación ya fue aceptada previamente")

    user.password_hash = hash_password(body.password)
    user.is_active = True
    user.invitation_accepted_at = datetime.now(UTC)
    user.terms_accepted_at = datetime.now(UTC)
    user.terms_version = body.terms_version or LEGAL_VERSION
    user.last_login_at = datetime.now(UTC)
    user.password_changed_at = datetime.now(UTC)

    # Invalida sesiones anteriores si las hubiera
    revoke_all_user_sessions(db, user.id)

    # Crea nueva sesión persistente para este cliente
    client_host = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent")
    raw_refresh, _ = create_user_session(db, user.id, user_agent=user_agent, ip_address=client_host)

    audit.record(
        db,
        action="auth.invitation_accepted",
        entity_type="user",
        entity_id=user.id,
        actor_user_id=user.id,
        gym_id=user.gym_id,
    )
    db.commit()
    s = get_settings()
    return Token(
        access_token=create_access_token(user.id),
        refresh_token=raw_refresh,
        expires_in=s.access_token_minutes * 60,
    )


class PasswordResetRequestIn(BaseModel):
    email: str = Field(min_length=5, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class PasswordResetConfirmIn(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=PASSWORD_MIN, max_length=128)


@router.post("/password-reset/request")
def request_password_reset(body: PasswordResetRequestIn, request: Request, db: DbSession, background: BackgroundTasks) -> dict[str, str]:
    """Envía por SMTP un enlace de un solo uso para restablecer la contraseña.

    Responde siempre de forma genérica para no revelar si el correo existe.
    """
    settings = get_settings()
    if settings.auth_provider != "local":
        raise HTTPException(status.HTTP_409_CONFLICT, "Las contraseñas se gestionan en el proveedor de autenticación externo")
    if not is_smtp_configured(settings):
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "El servidor SMTP no está configurado. Contacta con el administrador.",
        )

    email = body.email.strip().lower()
    blocked_for = reset_limiter.check_blocked(request, email)
    if blocked_for is not None:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Demasiadas solicitudes de recuperación. Inténtalo más tarde.",
            headers={"Retry-After": blocked_for},
        )
    reset_limiter.record_failure(request, email)

    user = db.scalar(select(User).where(func.lower(User.email) == email, User.deleted_at.is_(None)))
    if user and user.is_active and (user.gym is None or user.gym.is_active):
        now = datetime.now(UTC)
        db.execute(
            update(PasswordResetToken)
            .where(PasswordResetToken.user_id == user.id, PasswordResetToken.used_at.is_(None))
            .values(used_at=now)
        )
        raw_token = secrets.token_urlsafe(32)
        db.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=_hash_reset_token(raw_token),
                expires_at=now + timedelta(minutes=settings.password_reset_ttl_minutes),
            )
        )
        audit.record(
            db,
            action="auth.password_reset_requested",
            entity_type="user",
            entity_id=user.id,
            actor_user_id=user.id,
            gym_id=user.gym_id,
        )
        db.commit()
        reset_url = f"{settings.app_base_url.rstrip('/')}/reset-password?token={raw_token}"
        # En segundo plano: con SMTP lento la respuesta tardaría más si la cuenta existe, y eso delataría qué correos están registrados
        background.add_task(send_password_reset_email, user.email, user.first_name, reset_url, settings.password_reset_ttl_minutes)

    return {
        "status": "ok",
        "message": "Si existe una cuenta asociada a ese correo, recibirás un enlace para cambiar la contraseña.",
    }


def _load_valid_reset_token(db: DbSession, raw_token: str) -> PasswordResetToken:
    row = db.scalar(
        select(PasswordResetToken).where(PasswordResetToken.token_hash == _hash_reset_token(raw_token))
    )
    now = datetime.now(UTC)
    # expires_at llega con zona horaria (timestamptz): `.replace(tzinfo=UTC)` movería el instante si la sesión de la BD no va en UTC
    expires = row.expires_at if row is not None and row.expires_at.tzinfo else (row.expires_at.replace(tzinfo=UTC) if row is not None else None)
    if (
        row is None
        or row.used_at is not None
        or expires is None
        or expires <= now
        or row.user is None
        or row.user.deleted_at is not None
        or not row.user.is_active
        or (row.user.gym is not None and not row.user.gym.is_active)
    ):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "El enlace de recuperación no es válido o ha caducado")
    return row


@router.get("/password-reset/validate")
def validate_password_reset(token: str, db: DbSession) -> dict[str, object]:
    """Comprueba que un token de recuperación sigue activo sin revelarlo ni consumirlo."""
    row = _load_valid_reset_token(db, token)
    return {"valid": True, "first_name": row.user.first_name}


@router.post("/password-reset/confirm")
def confirm_password_reset(body: PasswordResetConfirmIn, db: DbSession, background: BackgroundTasks) -> dict[str, str]:
    """Aplica la nueva contraseña, consume el token y cierra sesiones previas."""
    if get_settings().auth_provider != "local":
        raise HTTPException(status.HTTP_409_CONFLICT, "Las contraseñas se gestionan en el proveedor de autenticación externo")
    row = _load_valid_reset_token(db, body.token)
    now = datetime.now(UTC)
    user = row.user
    user.password_hash = hash_password(body.new_password)
    user.password_changed_at = now
    row.used_at = now
    revoke_all_user_sessions(db, user.id)
    audit.record(
        db,
        action="auth.password_reset_completed",
        entity_type="user",
        entity_id=user.id,
        actor_user_id=user.id,
        gym_id=user.gym_id,
    )
    db.commit()
    if is_smtp_configured():
        background.add_task(send_password_changed_email, user.email, user.first_name)
    return {"status": "ok"}
