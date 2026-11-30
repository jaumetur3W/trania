import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select

from app.core import audit
from app.core.deps import DbSession, require
from app.core.permissions import Permission
from app.core.plans_guard import ensure_plan_feature
from app.core.tenancy import member_of
from app.models import Exercise, Member, SportProfile, User
from app.modules.members.router import _visible as visible_member
from app.modules.training.schemas import SportProfileIn, SportProfileOut
from app.modules.training.service import visible_exercises

router = APIRouter(tags=["sport-profile"])


def _validate_exercise_refs(db, gym_id, member_id, ids: list[uuid.UUID]) -> None:
    if not ids:
        return
    found = db.scalar(select(func.count(Exercise.id)).where(Exercise.id.in_(ids), Exercise.id.in_(
        visible_exercises(gym_id, member_id).with_only_columns(Exercise.id))))
    if found != len(set(ids)):
        raise HTTPException(422, "Algún ejercicio indicado no existe o no está disponible en tu gimnasio")


def _save(db, member: Member, body: SportProfileIn, actor: User) -> SportProfile:
    ensure_plan_feature(db, member.gym_id, "intelligence")
    if set(body.disliked_exercise_ids) & set(body.preferred_exercise_ids):
        raise HTTPException(422, "Un ejercicio no puede ser a la vez preferido y no deseado")
    _validate_exercise_refs(db, member.gym_id, member.id, [*body.disliked_exercise_ids, *body.preferred_exercise_ids])
    data = body.model_dump(exclude={"health_data_consent"})
    prof = db.scalar(select(SportProfile).where(SportProfile.member_id == member.id))
    created = prof is None
    if created:
        prof = SportProfile(gym_id=member.gym_id, member_id=member.id, health_data_consent_at=datetime.now(UTC), **data)
        db.add(prof)
    else:
        for k, v in data.items():
            setattr(prof, k, v)
    db.flush()
    # No se registran los valores (datos de salud): solo qué campos y quién.
    audit.record(db, action="sport_profile.create" if created else "sport_profile.update", entity_type="sport_profile",
                 entity_id=prof.id, actor_user_id=actor.id, gym_id=member.gym_id,
                 details={"member_id": str(member.id), "consent_attested_by": "self" if actor.id == member.user_id else "staff"})
    db.commit()
    db.refresh(prof)
    return prof


def _get(db, member: Member) -> SportProfile:
    prof = db.scalar(select(SportProfile).where(SportProfile.member_id == member.id))
    if prof is None:
        raise HTTPException(404, "El socio aún no tiene perfil deportivo")
    return prof


@router.get("/members/{member_id}/sport-profile", response_model=SportProfileOut)
def get_profile(member_id: uuid.UUID, db: DbSession, actor: User = Depends(require(Permission.SPORT_READ))) -> SportProfile:
    return _get(db, visible_member(db, actor, member_id))


@router.put("/members/{member_id}/sport-profile", response_model=SportProfileOut)
def put_profile(member_id: uuid.UUID, body: SportProfileIn, db: DbSession,
                actor: User = Depends(require(Permission.SPORT_WRITE))) -> SportProfile:
    return _save(db, visible_member(db, actor, member_id), body, actor)


def _me(db, user: User) -> Member:
    m = member_of(db, user)
    if m is None:
        raise HTTPException(404, "Tu cuenta no está vinculada a ninguna ficha de socio")
    return m


@router.get("/me/sport-profile", response_model=SportProfileOut, tags=["me"])
def my_profile(db: DbSession, user: User = Depends(require(Permission.WORKOUTS_SELF))) -> SportProfile:
    return _get(db, _me(db, user))


@router.put("/me/sport-profile", response_model=SportProfileOut, tags=["me"])
def put_my_profile(body: SportProfileIn, db: DbSession, user: User = Depends(require(Permission.WORKOUTS_SELF))) -> SportProfile:
    return _save(db, _me(db, user), body, user)
