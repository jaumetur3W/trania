import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select

from app.core.deps import DbSession, require
from app.core.permissions import Permission
from app.core.tenancy import GymId
from app.models import AccessLog, Member, User
from app.modules.memberships.logic import member_has_valid_membership

router = APIRouter(prefix="/access", tags=["access"])


class ScanIn(BaseModel):
    code: str
    direction: Literal["in", "out"] = "in"


class ScanOut(BaseModel):
    granted: bool
    reason: str | None = None
    member_id: uuid.UUID | None = None
    member_name: str | None = None


class AccessLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    member_id: uuid.UUID | None
    direction: str
    result: str
    reason: str | None
    method: str
    created_at: datetime


@router.post("/scan", response_model=ScanOut)
def scan(body: ScanIn, db: DbSession, gym_id: GymId,
         actor: User = Depends(require(Permission.ACCESS_SCAN))) -> ScanOut:
    """Valida un QR. Solo se resuelven códigos del propio gimnasio. La salida siempre se permite
    (para no atrapar a nadie dentro), pero se registra."""
    member = db.scalar(select(Member).where(Member.access_code == body.code, Member.gym_id == gym_id,
                                            Member.deleted_at.is_(None)))
    reason = None
    if member is None:
        reason = "unknown_code"
    elif body.direction == "in":
        if member.status != "active":
            reason = "member_inactive"
        elif not member_has_valid_membership(db, member.id, date.today()):
            reason = "no_valid_membership"
    granted = reason is None
    db.add(AccessLog(gym_id=gym_id, member_id=member.id if member else None,
                     direction=body.direction, result="granted" if granted else "denied", reason=reason))
    db.commit()
    return ScanOut(granted=granted, reason=reason, member_id=member.id if member else None,
                   member_name=f"{member.first_name} {member.last_name}" if member else None)


@router.get("/logs", response_model=list[AccessLogOut])
def logs(db: DbSession, gym_id: GymId, member_id: uuid.UUID | None = None, limit: int = 100,
         actor: User = Depends(require(Permission.ACCESS_READ))) -> list[AccessLog]:
    q = select(AccessLog).where(AccessLog.gym_id == gym_id)
    if member_id:
        q = q.where(AccessLog.member_id == member_id)
    return list(db.scalars(q.order_by(AccessLog.created_at.desc()).limit(max(1, min(limit, 500)))))


def occupancy(db, gym_id: uuid.UUID) -> int:
    """Personas dentro ahora: último movimiento concedido = 'in' (ventana de 6 h para
    descartar entradas sin salida registrada)."""
    since = datetime.now(UTC) - timedelta(hours=6)
    rows = db.execute(select(AccessLog.member_id, AccessLog.direction, AccessLog.created_at).where(
        AccessLog.gym_id == gym_id, AccessLog.result == "granted", AccessLog.member_id.is_not(None),
        AccessLog.created_at >= since).order_by(AccessLog.created_at)).all()
    last: dict[uuid.UUID, str] = {}
    for member_id, direction, _ in rows:
        last[member_id] = direction
    return sum(1 for d in last.values() if d == "in")
