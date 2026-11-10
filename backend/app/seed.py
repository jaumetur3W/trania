"""Siembra idempotente del catálogo global de ejercicios (desde el paquete trania_engines)."""
import json
from importlib import resources

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Exercise


def seed_global_exercises(db: Session) -> tuple[int, int]:
    """Inserta/actualiza por slug los ejercicios globales. Devuelve (creados, actualizados)."""
    raw = json.loads(resources.files("trania_engines").joinpath("data/exercises.json").read_text("utf-8"))
    existing = {e.slug: e for e in db.scalars(select(Exercise).where(Exercise.gym_id.is_(None)))}
    created = updated = 0
    for d in raw["exercises"]:
        fields = dict(
            name=d["name"], description=d.get("description"), primary_muscle=d["primary"],
            secondary_muscles=d.get("secondary", []), movement_pattern=d["pattern"], exercise_type=d["type"],
            equipment=d["equipment"], difficulty=d["difficulty"], joint_stress=d.get("joint_stress", []),
            technique=d.get("technique"), common_mistakes=d.get("common_mistakes", []),
            sets_min=d["sets"][0], sets_max=d["sets"][1], reps_min=d["reps"][0], reps_max=d["reps"][1],
            rest_seconds=d["rest_seconds"], rir_recommended=d["rir"],
        )
        ex = existing.get(d["slug"])
        if ex is None:
            db.add(Exercise(gym_id=None, slug=d["slug"], **fields))
            created += 1
        else:
            for k, v in fields.items():
                setattr(ex, k, v)
            updated += 1
    db.commit()
    return created, updated
