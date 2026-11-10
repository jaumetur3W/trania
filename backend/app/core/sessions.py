"""Gestión de sesiones persistentes y Refresh Tokens con rotación criptográfica y revocación."""
import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.session import UserSession

MAX_SESSION_DAYS = 365


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_user_session(
    db: Session,
    user_id: uuid.UUID,
    user_agent: str | None = None,
    ip_address: str | None = None,
    days: int = MAX_SESSION_DAYS,
) -> tuple[str, UserSession]:
    """Crea una nueva sesión persistente y devuelve (raw_refresh_token, session)."""
    raw_token = secrets.token_urlsafe(48)
    token_hash = _hash_token(raw_token)
    now = datetime.now(UTC)
    expires_at = now + timedelta(days=min(days, MAX_SESSION_DAYS))

    session = UserSession(
        user_id=user_id,
        refresh_token_hash=token_hash,
        created_at=now,
        expires_at=expires_at,
        last_used_at=now,
        user_agent=user_agent[:255] if user_agent else None,
        ip_address=ip_address[:45] if ip_address else None,
    )
    db.add(session)
    db.flush()
    return raw_token, session


def rotate_user_session(
    db: Session,
    refresh_token: str,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> tuple[str, UserSession]:
    """Valida un refresh token existente, lo invalida y emite un nuevo refresh token rotado.

    Si se detecta un intento de reutilización de un token revocado, se revocan todas las sesiones del usuario.
    """
    token_hash = _hash_token(refresh_token)
    session = db.scalar(
        select(UserSession).where(UserSession.refresh_token_hash == token_hash)
    )

    if session is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sesión no válida o expirada")

    now = datetime.now(UTC)

    # Detección de reutilización (Token Reuse Detection)
    if session.revoked_at is not None:
        # Posible ataque: revocar todas las sesiones del usuario de forma preventiva
        revoke_all_user_sessions(db, session.user_id)
        db.commit()
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "Alerta de seguridad: token ya utilizado o revocado. Inicia sesión de nuevo.",
        )

    if session.expires_at <= now:
        session.revoked_at = now
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "La sesión ha expirado. Inicia sesión de nuevo.")

    # Rotación: generar nuevo token
    new_raw_token = secrets.token_urlsafe(48)
    new_hash = _hash_token(new_raw_token)

    session.refresh_token_hash = new_hash
    session.last_used_at = now
    if user_agent:
        session.user_agent = user_agent[:255]
    if ip_address:
        session.ip_address = ip_address[:45]

    db.flush()
    return new_raw_token, session


def revoke_user_session(db: Session, refresh_token: str) -> bool:
    """Revoca una sesión específica por su refresh token."""
    token_hash = _hash_token(refresh_token)
    session = db.scalar(
        select(UserSession).where(UserSession.refresh_token_hash == token_hash)
    )
    if session and session.revoked_at is None:
        session.revoked_at = datetime.now(UTC)
        db.flush()
        return True
    return False


def revoke_all_user_sessions(db: Session, user_id: uuid.UUID) -> int:
    """Revoca todas las sesiones activas de un usuario (para administradores o cambio de contraseña)."""
    now = datetime.now(UTC)
    sessions = list(
        db.scalars(
            select(UserSession).where(
                UserSession.user_id == user_id,
                UserSession.revoked_at.is_(None),
            )
        )
    )
    for s in sessions:
        s.revoked_at = now
    db.flush()
    return len(sessions)
