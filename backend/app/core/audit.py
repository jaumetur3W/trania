import uuid
from typing import Any

from sqlalchemy.orm import Session

from app.models import AuditLog


def record(
    db: Session,
    *,
    action: str,
    entity_type: str,
    entity_id: uuid.UUID | str | None = None,
    actor_user_id: uuid.UUID | None = None,
    gym_id: uuid.UUID | None = None,
    details: dict[str, Any] | None = None,
) -> None:
    """Añade una entrada de auditoría a la sesión (se confirma con el commit de la petición).
    `details` nunca debe incluir contraseñas ni datos personales sensibles."""
    db.add(
        AuditLog(
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id) if entity_id else None,
            actor_user_id=actor_user_id,
            gym_id=gym_id,
            details=details or {},
        )
    )
