import secrets
import uuid
from datetime import UTC, date, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError

from app.core import audit
from app.core.deps import CurrentUser, DbSession, can_access_gym, has_permission, require, role_of
from app.core.permissions import Permission, Role
from app.core.plans_guard import ensure_can_add_member
from app.core.security import hash_password
from app.core.tenancy import GymId, employee_of, get_in_gym, get_scoped
from app.models import Employee, Invoice, Member, Membership, MembershipPlan, Payment, Role as RoleModel, User
from app.modules.members.rgpd import anonymize_member, export_member_data
from app.modules.members.schemas import MemberCreate, MemberOut, MemberUpdate, QrOut
from app.modules.memberships.logic import end_date_for
from app.modules.payments.invoice_render import build_invoice_detail
from app.modules.payments.schemas import InvoiceDetailOut

router = APIRouter(prefix="/members", tags=["members"])


def new_access_code() -> str:
    return secrets.token_urlsafe(24)


def _trainer_scope_ok(db, actor: User, member: Member) -> bool:
    """TRAINER solo accede a sus clientes asignados; el resto de roles con permiso, a todos los del gym."""
    if role_of(actor) is not Role.TRAINER:
        return True
    emp = employee_of(db, actor)
    return emp is not None and member.trainer_id == emp.id


def _visible(db, actor: User, member_id: uuid.UUID) -> Member:
    m = get_scoped(db, Member, member_id, actor, "Socio")
    if not _trainer_scope_ok(db, actor, m):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Socio no encontrado")
    return m


def _validate_refs(db, gym_id, trainer_id, user_id, current_member_id=None, actor=None) -> None:
    if trainer_id:
        emp = get_in_gym(db, Employee, trainer_id, gym_id, "Entrenador")
        if not emp.is_trainer:
            raise HTTPException(422, "El empleado indicado no es entrenador")
    if user_id:
        u = db.get(User, user_id)
        if u is None or u.deleted_at is not None or (actor and u.gym_id is not None and not can_access_gym(actor, u.gym_id)):
            raise HTTPException(404, "Usuario no encontrado")
        if u.role.name != Role.MEMBER.value:
            raise HTTPException(422, "El usuario vinculado debe tener rol MEMBER")
        existing_member = db.scalar(
            select(Member.id).where(
                Member.gym_id == gym_id,
                Member.user_id == user_id,
                Member.deleted_at.is_(None),
            )
        )
        if existing_member is not None and (current_member_id is None or existing_member != current_member_id):
            raise HTTPException(409, "El usuario ya es socio de este gimnasio")


@router.post("", response_model=MemberOut, status_code=201)
def create_member(
    body: MemberCreate, db: DbSession, gym_id: GymId,
    actor: User = Depends(require(Permission.MEMBERS_CREATE)),
) -> MemberOut:
    ensure_can_add_member(db, gym_id)

    temp_pw: str | None = None
    invitation_url: str | None = None
    assigned_user_id: uuid.UUID | None = body.user_id

    # 1. Caso A: Se especifica user_id para vincular
    if assigned_user_id is not None:
        user = db.get(User, assigned_user_id)
        if user is None or user.deleted_at is not None or (user.gym_id is not None and not can_access_gym(actor, user.gym_id)):
            raise HTTPException(404, "Usuario no encontrado")
        if user.role.name != Role.MEMBER.value:
            raise HTTPException(422, "El usuario vinculado debe tener rol MEMBER")
        existing_member = db.scalar(
            select(Member.id).where(
                Member.gym_id == gym_id,
                Member.user_id == user.id,
                Member.deleted_at.is_(None),
            )
        )
        if existing_member is not None:
            raise HTTPException(409, "El usuario ya es socio de este gimnasio")
        if user.gym_id is None:
            user.gym_id = gym_id
        _validate_refs(db, gym_id, body.trainer_id, None, actor=actor)

    # 2. Caso B: No se especificó user_id -> Vincular por email o crear cuenta de usuario nueva
    else:
        if body.create_user and not body.email:
            raise HTTPException(422, "El email es obligatorio para crear una cuenta de usuario")

        if not body.email:
            clean_email = f"socio.{uuid.uuid4().hex[:10]}@socio.trania.internal"
        else:
            clean_email = str(body.email).strip().lower()

        existing_user = db.scalar(
            select(User).where(func.lower(User.email) == clean_email, User.deleted_at.is_(None))
        )
        if existing_user is not None:
            if existing_user.role.name != Role.MEMBER.value:
                raise HTTPException(422, "El usuario vinculado debe tener rol MEMBER")
            existing_member = db.scalar(
                select(Member.id).where(
                    Member.gym_id == gym_id,
                    Member.user_id == existing_user.id,
                    Member.deleted_at.is_(None),
                )
            )
            if existing_member is not None:
                raise HTTPException(409, "Ya existe un socio con este email en este gimnasio")
            if existing_user.gym_id is None:
                existing_user.gym_id = gym_id
            assigned_user_id = existing_user.id
            _validate_refs(db, gym_id, body.trainer_id, None, actor=actor)
        else:
            if not has_permission(actor, Permission.USERS_CREATE):
                raise HTTPException(403, "Permiso insuficiente para crear usuarios")

            inv_token: str | None = None
            if body.password:
                pw = body.password
                temp_pw = None
            elif body.send_invitation:
                inv_token = secrets.token_urlsafe(32)
                invitation_url = f"/activate?token={inv_token}"
                pw = secrets.token_urlsafe(16)
                temp_pw = None
            else:
                pw = secrets.token_urlsafe(12)
                temp_pw = pw

            role_id = db.scalar(select(RoleModel.id).where(RoleModel.name == Role.MEMBER.value))
            user = User(
                gym_id=gym_id,
                role_id=role_id,
                email=clean_email,
                password_hash=hash_password(pw),
                first_name=body.first_name.strip(),
                last_name=body.last_name.strip(),
                phone=body.phone,
                is_active=True,
                invitation_token=inv_token,
                invitation_sent_at=datetime.now(UTC) if inv_token else None,
            )
            db.add(user)
            try:
                db.flush()
            except IntegrityError:
                db.rollback()
                raise HTTPException(409, "Ya existe un usuario con ese email") from None

            audit.record(
                db,
                action="user.create",
                entity_type="user",
                entity_id=user.id,
                actor_user_id=actor.id,
                gym_id=gym_id,
                details={"role": Role.MEMBER.value, "from_member_create": True, "invited": bool(inv_token)},
            )
            assigned_user_id = user.id
            _validate_refs(db, gym_id, body.trainer_id, None, actor=actor)

    # 3. Validar plan si se ha indicado mensualidad inicial
    plan = None
    if body.plan_id:
        if not has_permission(actor, Permission.MEMBERSHIPS_MANAGE):
            raise HTTPException(403, "Permiso insuficiente para asignar membresías")
        plan = get_in_gym(db, MembershipPlan, body.plan_id, gym_id, "Plan")
        if not plan.is_active:
            raise HTTPException(409, "El plan está desactivado")

    # 4. Crear socio
    member_data = body.model_dump(
        exclude={"create_user", "password", "send_invitation", "plan_id", "plan_start_date", "user_id"}
    )
    member_data["user_id"] = assigned_user_id
    m = Member(gym_id=gym_id, access_code=new_access_code(), **member_data)
    db.add(m)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Ese usuario ya está vinculado a un socio en este gimnasio") from None

    audit.record(
        db, action="member.create", entity_type="member", entity_id=m.id,
        actor_user_id=actor.id, gym_id=gym_id
    )

    # 5. Crear membresía inicial con la mensualidad indicada
    membership_id = None
    if plan:
        start_date = body.plan_start_date or date.today()
        end_date = end_date_for(start_date, plan.duration_days)
        membership = Membership(
            gym_id=gym_id,
            member_id=m.id,
            plan_id=plan.id,
            category=plan.category,
            start_date=start_date,
            end_date=end_date,
            price_cents=plan.price_cents,
            currency=plan.currency,
            status="active",
        )
        db.add(membership)
        db.flush()
        audit.record(
            db,
            action="membership.create",
            entity_type="membership",
            entity_id=membership.id,
            actor_user_id=actor.id,
            gym_id=gym_id,
            details={"member_id": str(m.id), "from_member_create": True},
        )
        membership_id = membership.id

    db.commit()
    db.refresh(m)
    out = MemberOut.model_validate(m)
    out.membership_id = membership_id
    out.temporary_password = temp_pw
    out.invitation_url = invitation_url
    return out


@router.get("", response_model=list[MemberOut])
def list_members(
    db: DbSession, gym_id: GymId, actor: User = Depends(require(Permission.MEMBERS_READ)),
    q: str | None = Query(None, max_length=100), status_: str | None = Query(None, alias="status"),
    trainer_id: uuid.UUID | None = None, limit: int = 50, offset: int = 0,
) -> list[Member]:
    stmt = select(Member).where(Member.gym_id == gym_id, Member.deleted_at.is_(None))
    if role_of(actor) is Role.TRAINER:
        emp = employee_of(db, actor)
        stmt = stmt.where(Member.trainer_id == (emp.id if emp else None))
    elif trainer_id:
        stmt = stmt.where(Member.trainer_id == trainer_id)
    if status_:
        stmt = stmt.where(Member.status == status_)
    if q:
        like = f"%{q.strip().lower()}%"
        stmt = stmt.where(or_(func.lower(Member.first_name).like(like),
                              func.lower(Member.last_name).like(like),
                              func.lower(func.coalesce(Member.email, "")).like(like)))
    stmt = stmt.order_by(func.lower(Member.last_name), func.lower(Member.first_name))
    return list(db.scalars(stmt.limit(max(1, min(limit, 200))).offset(max(0, offset))))


@router.get("/{member_id}", response_model=MemberOut)
def get_member(member_id: uuid.UUID, db: DbSession,
               actor: User = Depends(require(Permission.MEMBERS_READ))) -> Member:
    return _visible(db, actor, member_id)


@router.patch("/{member_id}", response_model=MemberOut)
def update_member(member_id: uuid.UUID, body: MemberUpdate, db: DbSession,
                  actor: User = Depends(require(Permission.MEMBERS_UPDATE))) -> Member:
    m = _visible(db, actor, member_id)
    changes = body.model_dump(exclude_unset=True)
    _validate_refs(db, m.gym_id, changes.get("trainer_id"), changes.get("user_id"), current_member_id=m.id, actor=actor)
    for k, v in changes.items():
        setattr(m, k, v)
    if changes.get("status") == "inactive" and m.left_at is None:
        m.left_at = date.today()
    if changes.get("status") == "active":
        m.left_at = None
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Ese usuario ya está vinculado a otro socio") from None
    audit.record(db, action="member.update", entity_type="member", entity_id=m.id,
                 actor_user_id=actor.id, gym_id=m.gym_id, details={"fields": sorted(changes)})
    db.commit()
    return m


@router.delete("/{member_id}", status_code=204)
def delete_member(member_id: uuid.UUID, db: DbSession,
                  actor: User = Depends(require(Permission.MEMBERS_DELETE))) -> Response:
    """Baja lógica (se conserva el historial de pagos y asistencia)."""
    m = _visible(db, actor, member_id)
    m.status, m.deleted_at, m.left_at = "inactive", datetime.now(UTC), m.left_at or date.today()
    audit.record(db, action="member.delete", entity_type="member", entity_id=m.id,
                 actor_user_id=actor.id, gym_id=m.gym_id)
    db.commit()
    return Response(status_code=204)


@router.get("/{member_id}/qr", response_model=QrOut)
def get_qr(member_id: uuid.UUID, db: DbSession,
           actor: User = Depends(require(Permission.MEMBERS_READ))) -> QrOut:
    return QrOut(access_code=_visible(db, actor, member_id).access_code)


@router.post("/{member_id}/qr/rotate", response_model=QrOut)
def rotate_qr(member_id: uuid.UUID, db: DbSession,
              actor: User = Depends(require(Permission.MEMBERS_UPDATE))) -> QrOut:
    m = _visible(db, actor, member_id)
    m.access_code = new_access_code()
    audit.record(db, action="member.qr_rotate", entity_type="member", entity_id=m.id,
                 actor_user_id=actor.id, gym_id=m.gym_id)
    db.commit()
    return QrOut(access_code=m.access_code)


# ------------------------------ RGPD (artículos 17 y 20) ------------------------------
@router.get("/{member_id}/export")
def export_member_rgpd(
    member_id: uuid.UUID,
    db: DbSession,
    actor: User = Depends(require(Permission.MEMBERS_READ)),
) -> dict:
    """RGPD Art. 20: Portabilidad de datos del socio solicitada por administración."""
    m = _visible(db, actor, member_id)
    return export_member_data(db, m)


@router.post("/{member_id}/anonymize")
def anonymize_member_rgpd(
    member_id: uuid.UUID,
    db: DbSession,
    actor: User = Depends(require(Permission.MEMBERS_DELETE)),
) -> dict:
    """RGPD Art. 17: Derecho de supresión / al olvido ejecutado por administración."""
    m = _visible(db, actor, member_id)
    return anonymize_member(db, m, actor.id)


# ------------------------------ vista del propio socio ------------------------------
me_router = APIRouter(prefix="/me", tags=["me"])


def _my_member(db, user: User) -> Member:
    from app.core.tenancy import member_of

    m = member_of(db, user)
    if m is None:
        raise HTTPException(404, "Tu cuenta no está vinculada a ninguna ficha de socio")
    return m


@me_router.get("/member", response_model=MemberOut)
def my_member(db: DbSession, user: CurrentUser) -> Member:
    return _my_member(db, user)


@me_router.get("/qr", response_model=QrOut)
def my_qr(db: DbSession, user: CurrentUser) -> QrOut:
    return QrOut(access_code=_my_member(db, user).access_code)


@me_router.get("/export")
def my_rgpd_export(db: DbSession, user: CurrentUser) -> dict:
    """RGPD Art. 20: Descarga de los propios datos del socio."""
    m = _my_member(db, user)
    return export_member_data(db, m)


@me_router.post("/anonymize")
def my_rgpd_anonymize(db: DbSession, user: CurrentUser) -> dict:
    """RGPD Art. 17: Derecho al olvido ejercido directamente por el socio."""
    m = _my_member(db, user)
    return anonymize_member(db, m, user.id)


@me_router.get("/invoices", response_model=list[InvoiceDetailOut])
def my_invoices(db: DbSession, user: CurrentUser) -> list[InvoiceDetailOut]:
    """Lista las facturas emitidas de cobros pertenecientes al socio autenticado."""
    m = _my_member(db, user)
    invoices = list(
        db.scalars(
            select(Invoice)
            .join(Payment, Invoice.payment_id == Payment.id)
            .where(Payment.member_id == m.id)
            .order_by(Invoice.issued_at.desc())
        )
    )
    return [build_invoice_detail(db, inv) for inv in invoices]
