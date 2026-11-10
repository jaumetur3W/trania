import secrets
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError

from app.core import audit
from app.core.config import get_settings
from app.core.deps import DbSession, can_access_gym, is_superadmin, require, role_of
from app.core.permissions import ASSIGNABLE_ROLES, Permission, Role
from app.core.security import hash_password
from app.core.sessions import revoke_all_user_sessions
from app.models import Gym, Member, User
from app.models import Role as RoleModel
from app.modules.users.schemas import (
    ResetPasswordIn,
    ResetPasswordOut,
    UserCreate,
    UserOut,
    UserUpdate,
    user_out,
)

router = APIRouter(prefix="/users", tags=["users"])


def _role_id(db: DbSession, role: Role) -> int:
    return db.scalar(select(RoleModel.id).where(RoleModel.name == role.value))


def _check_assignable(actor: User, role: Role) -> None:
    if role not in ASSIGNABLE_ROLES[role_of(actor)]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, f"No puedes asignar el rol {role.value}")


def _get_visible_user(db: DbSession, actor: User, user_id: uuid.UUID) -> User:
    target = db.get(User, user_id)
    if target is None or target.deleted_at is not None or not can_access_gym(actor, target.gym_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Usuario no encontrado")
    return target


@router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    body: UserCreate, db: DbSession, actor: User = Depends(require(Permission.USERS_CREATE))
) -> UserOut:
    _check_assignable(actor, body.role)
    if body.role is Role.SUPERADMIN:
        gym_id = None
        if body.gym_id is not None:
            raise HTTPException(422, "SUPERADMIN no pertenece a ningún gimnasio")
    else:
        gym_id = body.gym_id if is_superadmin(actor) else actor.gym_id
        if gym_id is None:
            raise HTTPException(422, "gym_id es obligatorio")
        gym = db.get(Gym, gym_id)
        if gym is None or not gym.is_active or not can_access_gym(actor, gym.id):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Gimnasio no encontrado")
    user = User(
        gym_id=gym_id, role_id=_role_id(db, body.role), email=body.email.lower(),
        password_hash=hash_password(body.password), first_name=body.first_name,
        last_name=body.last_name, phone=body.phone,
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Ya existe un usuario con ese email") from None
    audit.record(db, action="user.create", entity_type="user", entity_id=user.id,
                 actor_user_id=actor.id, gym_id=gym_id, details={"role": body.role.value})
    db.commit()
    db.refresh(user)
    return user_out(user)


@router.get("", response_model=list[UserOut])
def list_users(
    db: DbSession,
    actor: User = Depends(require(Permission.USERS_READ)),
    limit: int = 50,
    offset: int = 0,
    gym_id: uuid.UUID | None = None,
    role: Role | None = None,
    q: str | None = None,
    unaffiliated: bool = False,
    unlinked_member: bool = False,
) -> list[UserOut]:
    limit = max(1, min(limit, 200))
    stmt = select(User).where(User.deleted_at.is_(None))
    if is_superadmin(actor):
        if gym_id:
            stmt = stmt.where(User.gym_id == gym_id)
        elif unaffiliated:  # usuarios registrados que aún no pertenecen a ningún gimnasio
            stmt = stmt.where(User.gym_id.is_(None), User.role_id == _role_id(db, Role.MEMBER))
    else:
        stmt = stmt.where(User.gym_id == actor.gym_id)  # aislamiento por tenant
    if role:
        stmt = stmt.where(User.role_id == _role_id(db, role))
    if unlinked_member:  # cuentas que todavía no tienen ficha de socio (para elegirlas al dar de alta un socio)
        stmt = stmt.where(~select(Member.id).where(Member.user_id == User.id, Member.deleted_at.is_(None)).exists())
    if q:
        like = f"%{q.strip().lower()}%"
        stmt = stmt.where(or_(func.lower(User.email).like(like), func.lower(User.first_name).like(like),
                              func.lower(User.last_name).like(like)))
    rows = db.scalars(stmt.order_by(func.lower(User.email)).limit(limit).offset(max(0, offset)))
    return [user_out(u) for u in rows.unique()]


@router.get("/{user_id}", response_model=UserOut)
def get_user(
    user_id: uuid.UUID, db: DbSession, actor: User = Depends(require(Permission.USERS_READ))
) -> UserOut:
    return user_out(_get_visible_user(db, actor, user_id))


@router.patch("/{user_id}", response_model=UserOut)
def update_user(
    user_id: uuid.UUID,
    body: UserUpdate,
    db: DbSession,
    actor: User = Depends(require(Permission.USERS_UPDATE)),
) -> UserOut:
    target = _get_visible_user(db, actor, user_id)
    _check_assignable(actor, role_of(target))  # no se puede editar a quien no podrías crear
    changes = body.model_dump(exclude_unset=True)
    if target.id == actor.id and (
        changes.get("is_active") is False or ("role" in changes and changes["role"] != role_of(actor))
    ):
        raise HTTPException(400, "No puedes desactivarte ni cambiar tu propio rol")
    if "role" in changes:
        new_role = Role(changes.pop("role"))
        _check_assignable(actor, new_role)
        if (new_role is Role.SUPERADMIN) != (target.gym_id is None):
            raise HTTPException(422, "Cambio de rol incompatible con el ámbito del usuario")
        target.role_id = _role_id(db, new_role)
        changes["role"] = new_role.value
    if "password" in changes:
        target.password_hash = hash_password(changes.pop("password"))
        target.password_changed_at = datetime.now(UTC)  # invalida sus sesiones abiertas
        changes["password"] = "***"
    for k in ("first_name", "last_name", "phone", "is_active"):
        if k in changes:
            setattr(target, k, changes[k])
    audit.record(db, action="user.update", entity_type="user", entity_id=target.id,
                 actor_user_id=actor.id, gym_id=target.gym_id, details={"fields": sorted(changes)})
    db.commit()
    db.refresh(target)
    return user_out(target)


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: uuid.UUID,
    db: DbSession,
    actor: User = Depends(require(Permission.USERS_DEACTIVATE)),
) -> Response:
    """Baja lógica: conserva el registro (historial) pero bloquea el acceso y libera el email."""
    target = _get_visible_user(db, actor, user_id)
    _check_assignable(actor, role_of(target))
    if target.id == actor.id:
        raise HTTPException(400, "No puedes darte de baja a ti mismo")
    target.is_active = False
    target.deleted_at = datetime.now(UTC)
    revoke_all_user_sessions(db, target.id)
    audit.record(db, action="user.delete", entity_type="user", entity_id=target.id,
                 actor_user_id=actor.id, gym_id=target.gym_id)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{user_id}/reset-password", response_model=ResetPasswordOut)
def reset_password(
    user_id: uuid.UUID,
    db: DbSession,
    body: ResetPasswordIn | None = None,
    actor: User = Depends(require(Permission.USERS_UPDATE)),
) -> ResetPasswordOut:
    """El administrador fija una contraseña nueva (o genera una temporal) para un usuario de su ámbito.
    Las sesiones abiertas de ese usuario dejan de ser válidas. La contraseña nunca se registra en auditoría."""
    if get_settings().auth_provider != "local":
        raise HTTPException(409, "Las contraseñas se gestionan en el proveedor de autenticación externo")
    target = _get_visible_user(db, actor, user_id)
    _check_assignable(actor, role_of(target))
    if target.id == actor.id:
        raise HTTPException(400, "Para cambiar tu propia contraseña usa /auth/change-password")
    new = body.new_password if body else None
    generated = new is None
    if generated:
        new = secrets.token_urlsafe(12)  # 16 caracteres, ~96 bits
    target.password_hash = hash_password(new)
    target.password_changed_at = datetime.now(UTC)
    revoke_all_user_sessions(db, target.id)
    audit.record(db, action="user.password_reset", entity_type="user", entity_id=target.id, actor_user_id=actor.id,
                 gym_id=target.gym_id, details={"generated": generated})
    db.commit()
    return ResetPasswordOut(temporary_password=new if generated else None)


@router.post("/{user_id}/revoke-sessions")
def revoke_user_sessions_endpoint(
    user_id: uuid.UUID,
    db: DbSession,
    actor: User = Depends(require(Permission.USERS_UPDATE)),
) -> dict:
    """Revoca inmediatamente todas las sesiones persistentes y refresh tokens activos de un usuario."""
    target = _get_visible_user(db, actor, user_id)
    _check_assignable(actor, role_of(target))
    count = revoke_all_user_sessions(db, target.id)
    audit.record(
        db,
        action="user.sessions_revoked",
        entity_type="user",
        entity_id=target.id,
        actor_user_id=actor.id,
        gym_id=target.gym_id,
        details={"revoked_count": count},
    )
    db.commit()
    return {"status": "ok", "revoked_sessions": count}
