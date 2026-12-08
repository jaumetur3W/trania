import secrets
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.core import audit
from app.core.deps import DbSession, can_access_gym, require
from app.core.permissions import Permission, Role
from app.core.plans_guard import ensure_can_add_trainer
from app.core.security import hash_password
from app.core.tenancy import GymId, get_scoped
from app.models import Employee, Member, User
from app.models import Role as RoleModel
from app.modules.employees.schemas import EmployeeCreate, EmployeeOut, EmployeeUpdate

router = APIRouter(prefix="/employees", tags=["employees"])


def _flush(db) -> None:
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Ese usuario ya está vinculado a otro empleado en este gimnasio") from None


def _check_user(db, gym_id: uuid.UUID, user_id: uuid.UUID | None) -> None:
    if user_id is None:
        return
    u = db.get(User, user_id)
    if u is None or u.deleted_at is not None:
        raise HTTPException(404, "Usuario no encontrado")


@router.post("", response_model=EmployeeOut, status_code=201)
def create_employee(
    body: EmployeeCreate,
    db: DbSession,
    gym_id: GymId,
    actor: User = Depends(require(Permission.EMPLOYEES_MANAGE)),
) -> EmployeeOut:
    if body.is_trainer:
        ensure_can_add_trainer(db, gym_id)

    temp_pw: str | None = None
    invitation_url: str | None = None
    assigned_user_id: uuid.UUID | None = body.user_id

    # Caso 1: Se proporciona user_id existente
    if assigned_user_id is not None:
        user = db.get(User, assigned_user_id)
        if user is None or user.deleted_at is not None:
            raise HTTPException(404, "Usuario no encontrado")
        # Un administrador de otro centro no puede ser vinculado como empleado sin permisos sobre su gimnasio
        if user.role.name in (Role.ADMIN.value, Role.SUPERADMIN.value) and not can_access_gym(actor, user.gym_id):
            raise HTTPException(404, "Usuario no encontrado")
        # Comprobar que no está ya vinculado como empleado activo en este gimnasio
        existing_emp = db.scalar(
            select(Employee.id).where(
                Employee.gym_id == gym_id,
                Employee.user_id == user.id,
                Employee.deleted_at.is_(None),
            )
        )
        if existing_emp is not None:
            raise HTTPException(409, "Ese usuario ya forma parte del equipo de este gimnasio")

        target_role = Role.TRAINER if body.is_trainer else Role.ADMIN
        if user.role.name == Role.MEMBER.value:
            user.role_id = db.scalar(select(RoleModel.id).where(RoleModel.name == target_role.value))
        if user.gym_id is None:
            user.gym_id = gym_id

    # Caso 2: No se pasa user_id -> Se debe crear o vincular usuario por email
    else:
        if not body.email:
            clean_email = f"empleado.{uuid.uuid4().hex[:10]}@equipo.trania.internal"
        else:
            clean_email = str(body.email).strip().lower()

        existing_user = db.scalar(
            select(User).where(func.lower(User.email) == clean_email, User.deleted_at.is_(None))
        )
        target_role = Role.TRAINER if body.is_trainer else Role.ADMIN

        if existing_user is not None:
            # Comprobar que no es ya empleado en este gimnasio
            existing_emp = db.scalar(
                select(Employee.id).where(
                    Employee.gym_id == gym_id,
                    Employee.user_id == existing_user.id,
                    Employee.deleted_at.is_(None),
                )
            )
            if existing_emp is not None:
                raise HTTPException(409, "Ese usuario ya forma parte del equipo de este gimnasio")

            if existing_user.role.name == Role.MEMBER.value:
                existing_user.role_id = db.scalar(select(RoleModel.id).where(RoleModel.name == target_role.value))
            if existing_user.gym_id is None:
                existing_user.gym_id = gym_id
            assigned_user_id = existing_user.id
        else:
            # Crear cuenta de usuario nueva
            inv_token: str | None = None
            if body.password:
                pw = body.password
                temp_pw = None
            elif body.send_invitation:
                inv_token = secrets.token_urlsafe(32)
                invitation_url = f"/activate?token={inv_token}"
                pw = secrets.token_urlsafe(14)
                temp_pw = None
            else:
                pw = secrets.token_urlsafe(12)
                temp_pw = pw

            role_id = db.scalar(select(RoleModel.id).where(RoleModel.name == target_role.value))
            new_user = User(
                gym_id=gym_id,
                role_id=role_id,
                email=clean_email,
                password_hash=hash_password(pw),
                first_name=body.first_name,
                last_name=body.last_name,
                phone=body.phone,
                is_active=True,
                invitation_token=inv_token,
                invitation_sent_at=datetime.now(UTC) if inv_token else None,
            )
            db.add(new_user)
            db.flush()
            audit.record(
                db,
                action="user.create",
                entity_type="user",
                entity_id=new_user.id,
                actor_user_id=actor.id,
                gym_id=gym_id,
                details={"role": target_role.value, "from_employee_create": True},
            )
            assigned_user_id = new_user.id

    # Crear el registro del empleado
    emp_data = body.model_dump(exclude={"create_user", "password", "send_invitation", "user_id"})
    e = Employee(gym_id=gym_id, user_id=assigned_user_id, **emp_data)
    db.add(e)
    _flush(db)
    audit.record(
        db,
        action="employee.create",
        entity_type="employee",
        entity_id=e.id,
        actor_user_id=actor.id,
        gym_id=gym_id,
    )
    db.commit()
    db.refresh(e)

    out = EmployeeOut.model_validate(e)
    out.temporary_password = temp_pw
    out.invitation_url = invitation_url
    return out


@router.get("", response_model=list[EmployeeOut])
def list_employees(db: DbSession, gym_id: GymId, trainers_only: bool = False,
                   actor: User = Depends(require(Permission.EMPLOYEES_READ))) -> list[Employee]:
    q = select(Employee).where(Employee.gym_id == gym_id, Employee.deleted_at.is_(None))
    if trainers_only:
        q = q.where(Employee.is_trainer.is_(True))
    return list(db.scalars(q.order_by(func.lower(Employee.last_name))))


@router.get("/{employee_id}", response_model=EmployeeOut)
def get_employee(employee_id: uuid.UUID, db: DbSession,
                 actor: User = Depends(require(Permission.EMPLOYEES_READ))) -> Employee:
    return get_scoped(db, Employee, employee_id, actor, "Empleado")


@router.patch("/{employee_id}", response_model=EmployeeOut)
def update_employee(employee_id: uuid.UUID, body: EmployeeUpdate, db: DbSession,
                    actor: User = Depends(require(Permission.EMPLOYEES_MANAGE))) -> Employee:
    e = get_scoped(db, Employee, employee_id, actor, "Empleado")
    changes = body.model_dump(exclude_unset=True)
    _check_user(db, e.gym_id, changes.get("user_id"))
    if changes.get("is_trainer") is True and not e.is_trainer:
        ensure_can_add_trainer(db, e.gym_id)
    if changes.get("is_trainer") is False:
        # dejar de ser entrenador desasigna a sus clientes
        for m in db.scalars(select(Member).where(Member.trainer_id == e.id)):
            m.trainer_id = None
    for k, v in changes.items():
        setattr(e, k, v)
    _flush(db)
    audit.record(db, action="employee.update", entity_type="employee", entity_id=e.id,
                 actor_user_id=actor.id, gym_id=e.gym_id, details={"fields": sorted(changes)})
    db.commit()
    return e


@router.delete("/{employee_id}", status_code=204)
def delete_employee(employee_id: uuid.UUID, db: DbSession,
                    actor: User = Depends(require(Permission.EMPLOYEES_MANAGE))) -> Response:
    e = get_scoped(db, Employee, employee_id, actor, "Empleado")
    e.is_active, e.deleted_at = False, datetime.now(UTC)
    for m in db.scalars(select(Member).where(Member.trainer_id == e.id)):
        m.trainer_id = None
    audit.record(db, action="employee.delete", entity_type="employee", entity_id=e.id,
                 actor_user_id=actor.id, gym_id=e.gym_id)
    db.commit()
    return Response(status_code=204)
