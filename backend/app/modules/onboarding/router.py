"""Alta autónoma: una persona se registra sin gimnasio y se une a uno pagando online.

Hasta que el pago se confirma el usuario no pertenece a ningún tenant: solo puede ver el catálogo público
(nombre/ciudad de gimnasios activos y sus tarifas) y su propio checkout. El gimnasio no ve nada de él
hasta entonces, salvo un socio en estado «inactive» creado al iniciar el pago.
"""
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select

from app.core import audit
from app.core.deps import CurrentUser, DbSession, role_of
from app.core.permissions import Role
from app.core.plans_config import get_plan_definition
from app.models import CheckoutSession, Gym, Member, MembershipPlan, Payment
from app.modules.checkout.providers import CheckoutProvider, get_provider
from app.modules.checkout.router import CheckoutOut, create_checkout
from app.modules.members.router import new_access_code
from app.modules.personal.service import is_personal_space

router = APIRouter(prefix="/onboarding", tags=["onboarding"])


def unaffiliated(user: CurrentUser):
    """Sin gimnasio, o entrenando por su cuenta en su espacio personal (puede unirse a un gimnasio cuando quiera)."""
    if role_of(user) is not Role.MEMBER or not (user.gym_id is None or is_personal_space(user)):
        raise HTTPException(403, "Solo disponible para usuarios que aún no pertenecen a un gimnasio")
    return user


class GymCard(BaseModel):
    id: uuid.UUID
    name: str
    city: str | None
    # El plan comercial del gimnasio incluye perfil deportivo y rutinas inteligentes (si no, no podrá generarlas allí)
    training_included: bool = True


class PlanCard(BaseModel):
    id: uuid.UUID
    name: str
    description: str | None
    price_cents: int
    currency: str
    duration_days: int
    category: str


class JoinIn(BaseModel):
    gym_id: uuid.UUID
    plan_id: uuid.UUID


@router.get("/gyms", response_model=list[GymCard])
def gyms(db: DbSession, _=Depends(unaffiliated)) -> list[GymCard]:
    rows = db.scalars(select(Gym).where(Gym.is_active.is_(True), Gym.kind == "gym").order_by(Gym.city, Gym.name).limit(200))
    return [GymCard(id=g.id, name=g.name, city=g.city,
                    training_included="intelligence" in get_plan_definition(g.plan_tier).features) for g in rows]


@router.get("/gyms/{gym_id}/plans", response_model=list[PlanCard])
def gym_plans(gym_id: uuid.UUID, db: DbSession, _=Depends(unaffiliated)) -> list[MembershipPlan]:
    gym = db.get(Gym, gym_id)
    if gym is None or not gym.is_active:
        raise HTTPException(404, "Gimnasio no encontrado")
    return list(db.scalars(select(MembershipPlan).where(
        MembershipPlan.gym_id == gym_id, MembershipPlan.is_active.is_(True), MembershipPlan.price_cents > 0,
        MembershipPlan.category == "access").order_by(MembershipPlan.price_cents)))


@router.post("/join", response_model=CheckoutOut, status_code=201)
def join(body: JoinIn, request: Request, db: DbSession, user=Depends(unaffiliated),
         provider: CheckoutProvider = Depends(get_provider)) -> CheckoutOut:
    """Inicia el pago de una tarifa de acceso para unirse al gimnasio. Al confirmarse el cobro el usuario
    pasa a ser socio activo de ese gimnasio (ver checkout.fulfill)."""
    gym = db.get(Gym, body.gym_id)
    plan = db.get(MembershipPlan, body.plan_id)
    if (gym is None or not gym.is_active or gym.kind != "gym" or plan is None or plan.gym_id != gym.id or not plan.is_active
            or plan.category != "access" or plan.price_cents <= 0):
        raise HTTPException(404, "Gimnasio o tarifa no encontrados")
    member = db.scalar(select(Member).where(Member.user_id == user.id, Member.deleted_at.is_(None)))
    if is_personal_space(user):
        # Conserva su ficha (y todo su historial): pasa al gimnasio cuando se confirma el pago (checkout.fulfill)
        if member is None or member.status != "active":
            raise HTTPException(409, "Tu espacio personal no está activo")
        for old in db.scalars(select(CheckoutSession).where(CheckoutSession.member_id == member.id,
                                                            CheckoutSession.status == "open")):
            old.status = "expired"
            db.get(Payment, old.payment_id).status = "failed"
    elif member is None:
        member = Member(gym_id=gym.id, user_id=user.id, first_name=user.first_name, last_name=user.last_name,
                        email=user.email, phone=user.phone, status="inactive", access_code=new_access_code())
        db.add(member)
    elif member.status == "active":
        raise HTTPException(409, "Ya eres socio de un gimnasio")
    else:  # un intento anterior abandonado: se reasigna (no tiene historial) y se anulan sus pagos abiertos
        for old in db.scalars(select(CheckoutSession).where(CheckoutSession.member_id == member.id,
                                                            CheckoutSession.status == "open")):
            old.status = "expired"
            db.get(Payment, old.payment_id).status = "failed"
        member.gym_id = gym.id
    db.flush()
    audit.record(db, action="member.join_requested", entity_type="member", entity_id=member.id,
                 actor_user_id=user.id, gym_id=gym.id)
    return create_checkout(db, user, member, plan, provider)
