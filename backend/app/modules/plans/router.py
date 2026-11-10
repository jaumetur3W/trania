import uuid

from fastapi import APIRouter, Depends, Response
from sqlalchemy import func, select

from app.core import audit
from app.core.deps import DbSession, require
from app.core.permissions import Permission
from app.core.tenancy import GymId, get_scoped
from app.models import MembershipPlan, User
from app.modules.plans.schemas import PlanCreate, PlanOut, PlanUpdate

router = APIRouter(prefix="/plans", tags=["membership-plans"])


@router.post("", response_model=PlanOut, status_code=201)
def create_plan(body: PlanCreate, db: DbSession, gym_id: GymId,
                actor: User = Depends(require(Permission.PLANS_MANAGE))) -> MembershipPlan:
    p = MembershipPlan(gym_id=gym_id, **body.model_dump())
    db.add(p)
    db.flush()
    audit.record(db, action="plan.create", entity_type="plan", entity_id=p.id,
                 actor_user_id=actor.id, gym_id=gym_id)
    db.commit()
    return p


@router.get("", response_model=list[PlanOut])
def list_plans(db: DbSession, gym_id: GymId, include_inactive: bool = False,
               actor: User = Depends(require(Permission.PLANS_READ))) -> list[MembershipPlan]:
    q = select(MembershipPlan).where(MembershipPlan.gym_id == gym_id)
    if not include_inactive:
        q = q.where(MembershipPlan.is_active.is_(True))
    return list(db.scalars(q.order_by(func.lower(MembershipPlan.name))))


@router.get("/{plan_id}", response_model=PlanOut)
def get_plan(plan_id: uuid.UUID, db: DbSession,
             actor: User = Depends(require(Permission.PLANS_READ))) -> MembershipPlan:
    return get_scoped(db, MembershipPlan, plan_id, actor, "Plan")


@router.patch("/{plan_id}", response_model=PlanOut)
def update_plan(plan_id: uuid.UUID, body: PlanUpdate, db: DbSession,
                actor: User = Depends(require(Permission.PLANS_MANAGE))) -> MembershipPlan:
    """Cambiar precio/duración NO altera las membresías ya contratadas (precio congelado)."""
    p = get_scoped(db, MembershipPlan, plan_id, actor, "Plan")
    changes = body.model_dump(exclude_unset=True)
    for k, v in changes.items():
        setattr(p, k, v)
    audit.record(db, action="plan.update", entity_type="plan", entity_id=p.id,
                 actor_user_id=actor.id, gym_id=p.gym_id, details={"fields": sorted(changes)})
    db.commit()
    return p


@router.delete("/{plan_id}", status_code=204)
def deactivate_plan(plan_id: uuid.UUID, db: DbSession,
                    actor: User = Depends(require(Permission.PLANS_MANAGE))) -> Response:
    p = get_scoped(db, MembershipPlan, plan_id, actor, "Plan")
    p.is_active = False
    audit.record(db, action="plan.deactivate", entity_type="plan", entity_id=p.id,
                 actor_user_id=actor.id, gym_id=p.gym_id)
    db.commit()
    return Response(status_code=204)
