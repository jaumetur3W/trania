import uuid
from datetime import UTC, datetime, timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from sqlalchemy import delete
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.session import RevokedToken

_hasher = PasswordHasher()
# Hash ficticio para igualar tiempos cuando el usuario no existe (anti user-enumeration).
_DUMMY_HASH = _hasher.hash("trania-dummy-password")


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    try:
        return _hasher.verify(password_hash or _DUMMY_HASH, password) and password_hash is not None
    except (VerifyMismatchError, InvalidHashError):
        return False


def revoke_jwt(db: Session, jti: str | None, expires_at: datetime | None) -> None:
    """Guarda el `jti` en la BD (sobrevive a reinicios). Solo hace falta recordarlo hasta que el token caduque,
    así que de paso se purgan los ya caducados. No hace commit: lo hace quien llama."""
    if not jti:
        return
    now = datetime.now(UTC)
    exp = expires_at or now + timedelta(minutes=get_settings().access_token_minutes)
    db.execute(delete(RevokedToken).where(RevokedToken.expires_at < now))
    db.execute(
        pg_insert(RevokedToken).values(jti=jti, expires_at=exp).on_conflict_do_nothing(index_elements=["jti"])
    )


def is_jwt_revoked(db: Session, jti: str | None) -> bool:
    return bool(jti) and db.get(RevokedToken, jti) is not None


def create_access_token(user_id: uuid.UUID) -> str:
    s = get_settings()
    now = datetime.now(UTC)
    token_id = uuid.uuid4().hex
    payload = {
        "sub": str(user_id),
        "aud": s.jwt_audience,
        "iat": now,
        "exp": now + timedelta(minutes=s.access_token_minutes),
        "jti": token_id,
    }
    return jwt.encode(payload, s.jwt_secret, algorithm=s.jwt_algorithm)


def decode_access_token_claims(token: str) -> tuple[uuid.UUID, int | None, str | None, datetime]:
    """Devuelve users.id, issued_at, jti y caducidad, o lanza jwt.PyJWTError / ValueError.
    Solo valida la firma y los claims; la revocación (logout) se comprueba aparte con `is_jwt_revoked`."""
    s = get_settings()
    payload = jwt.decode(
        token,
        s.jwt_secret,
        algorithms=[s.jwt_algorithm],  # lista fija: evita confusión de algoritmo
        audience=s.jwt_audience,
        options={"require": ["exp", "sub", "jti"]},
    )
    return uuid.UUID(payload["sub"]), payload.get("iat"), payload.get("jti"), datetime.fromtimestamp(payload["exp"], UTC)


def decode_access_token(token: str) -> uuid.UUID:
    """Devuelve users.id o lanza jwt.PyJWTError / ValueError."""
    return decode_access_token_claims(token)[0]
