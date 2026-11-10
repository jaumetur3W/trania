import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.core import audit
from app.core.deps import DbSession, require
from app.core.permissions import Permission, Role
from app.core.plans_guard import ensure_can_add_trainer
from app.core.tenancy import GymId, get_scoped
from app.models import Employee, Member, User
from app.modules.employees.schemas import EmployeeCreate, EmployeeOut, EmployeeUpdate

router = APIRouter(prefix="/employees", tags=["employees"])


def _check_user(db, gym_id, user_id) -> None:
    if user_id is None:
        return
    u = db.get(User, user_id)
    if u is None or u.gym_id != gym_id or u.deleted_at is not None:
        raise HTTPException(404, "Usuario no encontrado")
    if u.role.name not in (Role.TRAINER.value, Role.ADMIN.value):
        raise HTTPException(422, "El usuario vinculado debe ser TRAINER o ADMIN")


def _flush(db) -> None:
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Ese usuario ya está vinculado a otro empleado") from None


@router.post("", response_model=EmployeeOut, status_code=201)
def create_employee(body: EmployeeCreate, db: DbSession, gym_id: GymId,
                    actor: User = Depends(require(Permission.EMPLOYEES_MANAGE))) -> Employee:
    if body.is_trainer:
        ensure_can_add_trainer(db, gym_id)
    _check_user(db, gym_id, body.user_id)
    e = Employee(gym_id=gym_id, **body.model_dump())
    db.add(e)
    _flush(db)
    audit.record(db, action="employee.create", entity_type="employee", entity_id=e.id,
                 actor_user_id=actor.id, gym_id=gym_id)
    db.commit()
    return e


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
