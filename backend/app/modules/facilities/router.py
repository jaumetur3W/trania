import uuid

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.core import audit
from app.core.deps import DbSession, require
from app.core.permissions import Permission
from app.core.tenancy import GymId, get_in_gym, get_scoped
from app.models import Equipment, EquipmentEvent, Room, User
from app.modules.facilities import scan as qr_scan
from app.modules.facilities.schemas import (
    EquipmentIn,
    EquipmentOut,
    EquipmentUpdate,
    EventIn,
    EventOut,
    RoomIn,
    RoomOut,
    RoomUpdate,
    ScanIn,
    ScanOut,
)

router = APIRouter(tags=["facilities"])
_STATUS_BY_KIND = {"breakdown": "out_of_order", "maintenance": "maintenance", "repaired": "available"}


def _dup(db, entity: str) -> None:
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, f"Ya existe {entity} con ese nombre") from None


@router.post("/rooms", response_model=RoomOut, status_code=201)
def create_room(body: RoomIn, db: DbSession, gym_id: GymId,
                actor: User = Depends(require(Permission.FACILITIES_MANAGE))) -> Room:
    r = Room(gym_id=gym_id, **body.model_dump())
    db.add(r)
    _dup(db, "una sala")
    audit.record(db, action="room.create", entity_type="room", entity_id=r.id,
                 actor_user_id=actor.id, gym_id=gym_id)
    db.commit()
    return r


@router.get("/rooms", response_model=list[RoomOut])
def list_rooms(db: DbSession, gym_id: GymId,
               actor: User = Depends(require(Permission.FACILITIES_READ))) -> list[Room]:
    return list(db.scalars(select(Room).where(Room.gym_id == gym_id).order_by(func.lower(Room.name))))


@router.patch("/rooms/{room_id}", response_model=RoomOut)
def update_room(room_id: uuid.UUID, body: RoomUpdate, db: DbSession,
                actor: User = Depends(require(Permission.FACILITIES_MANAGE))) -> Room:
    r = get_scoped(db, Room, room_id, actor, "Sala")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(r, k, v)
    _dup(db, "una sala")
    audit.record(db, action="room.update", entity_type="room", entity_id=r.id,
                 actor_user_id=actor.id, gym_id=r.gym_id)
    db.commit()
    return r


@router.delete("/rooms/{room_id}", status_code=204)
def deactivate_room(room_id: uuid.UUID, db: DbSession,
                    actor: User = Depends(require(Permission.FACILITIES_MANAGE))) -> Response:
    r = get_scoped(db, Room, room_id, actor, "Sala")
    r.is_active = False
    audit.record(db, action="room.deactivate", entity_type="room", entity_id=r.id,
                 actor_user_id=actor.id, gym_id=r.gym_id)
    db.commit()
    return Response(status_code=204)


@router.post("/equipment", response_model=EquipmentOut, status_code=201)
def create_equipment(body: EquipmentIn, db: DbSession, gym_id: GymId,
                     actor: User = Depends(require(Permission.EQUIPMENT_MANAGE))) -> Equipment:
    if body.room_id:
        get_in_gym(db, Room, body.room_id, gym_id, "Sala")
    e = Equipment(gym_id=gym_id, **body.model_dump())
    db.add(e)
    _dup(db, "un equipo")
    audit.record(db, action="equipment.create", entity_type="equipment", entity_id=e.id,
                 actor_user_id=actor.id, gym_id=gym_id)
    db.commit()
    return e


@router.post("/equipment/scan", response_model=ScanOut)
def scan_equipment_qr(body: ScanIn, db: DbSession, gym_id: GymId,
                      actor: User = Depends(require(Permission.EQUIPMENT_MANAGE))) -> dict:
    """Interpreta el QR de una máquina y propone la ficha. No guarda nada: el administrador la revisa y la crea."""
    try:
        proposal = qr_scan.scan(body.content)
    except qr_scan.ScanError as exc:
        raise HTTPException(422, str(exc)) from None
    url = proposal["info_url"]
    proposal["already_registered"] = bool(url) and db.scalar(
        select(func.count()).select_from(Equipment).where(
            Equipment.gym_id == gym_id, Equipment.is_active.is_(True), Equipment.info_url == url)) > 0
    return proposal


@router.get("/equipment", response_model=list[EquipmentOut])
def list_equipment(db: DbSession, gym_id: GymId, status: str | None = None,
                   category: str | None = None, room_id: uuid.UUID | None = None,
                   actor: User = Depends(require(Permission.FACILITIES_READ))) -> list[Equipment]:
    q = select(Equipment).where(Equipment.gym_id == gym_id, Equipment.is_active.is_(True))
    if status:
        q = q.where(Equipment.status == status)
    if category:
        q = q.where(Equipment.category == category)
    if room_id:
        q = q.where(Equipment.room_id == room_id)
    return list(db.scalars(q.order_by(func.lower(Equipment.name))))


@router.patch("/equipment/{equipment_id}", response_model=EquipmentOut)
def update_equipment(equipment_id: uuid.UUID, body: EquipmentUpdate, db: DbSession,
                     actor: User = Depends(require(Permission.EQUIPMENT_MANAGE))) -> Equipment:
    e = get_scoped(db, Equipment, equipment_id, actor, "Equipo")
    changes = body.model_dump(exclude_unset=True)
    if changes.get("room_id"):
        get_in_gym(db, Room, changes["room_id"], e.gym_id, "Sala")
    for k, v in changes.items():
        setattr(e, k, v)
    _dup(db, "un equipo")
    audit.record(db, action="equipment.update", entity_type="equipment", entity_id=e.id,
                 actor_user_id=actor.id, gym_id=e.gym_id, details={"fields": sorted(changes)})
    db.commit()
    return e


@router.delete("/equipment/{equipment_id}", status_code=204)
def retire_equipment(equipment_id: uuid.UUID, db: DbSession,
                     actor: User = Depends(require(Permission.EQUIPMENT_MANAGE))) -> Response:
    e = get_scoped(db, Equipment, equipment_id, actor, "Equipo")
    e.is_active = False
    audit.record(db, action="equipment.retire", entity_type="equipment", entity_id=e.id,
                 actor_user_id=actor.id, gym_id=e.gym_id)
    db.commit()
    return Response(status_code=204)


@router.post("/equipment/{equipment_id}/events", response_model=EventOut, status_code=201)
def add_event(equipment_id: uuid.UUID, body: EventIn, db: DbSession,
              actor: User = Depends(require(Permission.EQUIPMENT_MANAGE))) -> EquipmentEvent:
    """Registra avería/mantenimiento/reparación y actualiza la disponibilidad del equipo."""
    e = get_scoped(db, Equipment, equipment_id, actor, "Equipo")
    ev = EquipmentEvent(gym_id=e.gym_id, equipment_id=e.id, kind=body.kind,
                        description=body.description, created_by=actor.id)
    e.status = _STATUS_BY_KIND[body.kind]
    db.add(ev)
    db.flush()
    audit.record(db, action=f"equipment.{body.kind}", entity_type="equipment", entity_id=e.id,
                 actor_user_id=actor.id, gym_id=e.gym_id)
    db.commit()
    return ev


@router.get("/equipment/{equipment_id}/events", response_model=list[EventOut])
def list_events(equipment_id: uuid.UUID, db: DbSession,
                actor: User = Depends(require(Permission.FACILITIES_READ))) -> list[EquipmentEvent]:
    e = get_scoped(db, Equipment, equipment_id, actor, "Equipo")
    return list(db.scalars(select(EquipmentEvent).where(EquipmentEvent.equipment_id == e.id)
                           .order_by(EquipmentEvent.created_at.desc())))
