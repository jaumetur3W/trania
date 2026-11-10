import uuid
from datetime import UTC, datetime, timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

from app.core.config import get_settings

_hasher = PasswordHasher()
# Hash ficticio para igualar tiempos cuando el usuario no existe (anti user-enumeration).
_DUMMY_HASH = _hasher.hash("trania-dummy-password")
_REVOKED_JWT_IDS: set[str] = set()


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    try:
        return _hasher.verify(password_hash or _DUMMY_HASH, password) and password_hash is not None
    except (VerifyMismatchError, InvalidHashError):
        return False


def revoke_jwt(jti: str | None) -> None:
    if jti:
        _REVOKED_JWT_IDS.add(jti)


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


def decode_access_token_claims(token: str) -> tuple[uuid.UUID, int | None, str | None]:
    """Devuelve users.id, issued_at y jti o lanza jwt.PyJWTError / ValueError."""
    s = get_settings()
    payload = jwt.decode(
        token,
        s.jwt_secret,
        algorithms=[s.jwt_algorithm],  # lista fija: evita confusión de algoritmo
        audience=s.jwt_audience,
        options={"require": ["exp", "sub", "jti"]},
    )
    jti = payload.get("jti")
    if jti in _REVOKED_JWT_IDS:
        raise jwt.InvalidTokenError("token revoked")
    return uuid.UUID(payload["sub"]), payload.get("iat"), jti


def decode_access_token(token: str) -> uuid.UUID:
    """Devuelve users.id o lanza jwt.PyJWTError / ValueError."""
    return decode_access_token_claims(token)[0]
