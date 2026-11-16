"""Disponibilidad operativa del material del gimnasio (tabla `equipment`).

Los ejercicios declaran etiquetas de material (barbell, dumbbell, machine, cable, bench, rack, bodyweight); el
inventario del gimnasio usa categorías (machine, bench, barbell, dumbbell, pulley…). Regla:
- Una etiqueta queda BLOQUEADA solo si el gimnasio tiene material activo de esa categoría y NINGUNO está
  operativo (status = 'available'; el resto de estados = averiado o en mantenimiento).
- Si el gimnasio no ha registrado nada de esa categoría, no se sabe: se considera disponible (no se penaliza
  a un gimnasio que aún no ha rellenado su inventario).
- `rack` y `bodyweight` no se inventarían y siempre se consideran disponibles.
"""
import uuid
from dataclasses import dataclass, field

from sqlalchemy import select
from sqlalchemy.orm import Session
from trania_engines.catalog import EQUIPMENT

from app.models import Equipment

TAG_TO_CATEGORY = {"barbell": "barbell", "dumbbell": "dumbbell", "machine": "machine", "cable": "pulley", "bench": "bench"}


@dataclass(frozen=True)
class OperationalEquipment:
    available: frozenset[str]
    blocked: frozenset[str]
    out_of_service: dict[str, list[str]] = field(default_factory=dict)  # etiqueta -> nombres de equipos no operativos


def operational_equipment(db: Session, gym_id: uuid.UUID) -> OperationalEquipment:
    rows = db.execute(
        select(Equipment.category, Equipment.status, Equipment.name).where(Equipment.gym_id == gym_id, Equipment.is_active.is_(True))
    ).all()
    blocked: set[str] = set()
    detail: dict[str, list[str]] = {}
    for tag, category in TAG_TO_CATEGORY.items():
        of_cat = [r for r in rows if r.category == category]
        if of_cat and not any(r.status == "available" for r in of_cat):
            blocked.add(tag)
        down = sorted(r.name for r in of_cat if r.status != "available")
        if down:
            detail[tag] = down
    return OperationalEquipment(frozenset(set(EQUIPMENT) - blocked), frozenset(blocked), detail)
