"""Tipos y constantes compartidos por los motores."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from importlib import resources

MUSCLES = {
    "chest": "Pecho",
    "lats": "Dorsales",
    "upper_back": "Espalda alta",
    "shoulders": "Hombros",
    "rear_delts": "Deltoides posterior",
    "biceps": "Bíceps",
    "triceps": "Tríceps",
    "quads": "Cuádriceps",
    "hamstrings": "Isquiotibiales",
    "glutes": "Glúteos",
    "calves": "Gemelos",
    "abs": "Abdominales",
}
# Músculos pequeños: reciben volumen indirecto de los ejercicios compuestos, por eso su objetivo es menor.
SMALL_MUSCLES = frozenset({"biceps", "triceps", "rear_delts", "calves", "abs"})
EQUIPMENT = ("barbell", "dumbbell", "machine", "cable", "bench", "rack", "bodyweight")
JOINTS = ("knee", "shoulder", "lower_back", "elbow", "wrist", "hip", "neck")
GOALS = ("hypertrophy", "strength", "fat_loss", "reconditioning", "maintenance")
LEVELS = ("beginner", "intermediate", "advanced")


@dataclass(frozen=True)
class ExerciseSpec:
    """Ejercicio tal y como lo ve el motor. La biblioteca puede crecer sin cambiar el motor."""

    id: str
    name: str
    primary: str
    secondary: tuple[str, ...]
    pattern: str
    type: str  # "compound" | "isolation"
    equipment: tuple[str, ...]  # todo el equipo listado es necesario
    difficulty: int  # 1 principiante, 2 intermedio, 3 avanzado
    joint_stress: tuple[str, ...] = ()
    reps_range: tuple[int, int] = (8, 12)
    rest_seconds: int = 90
    rir: int = 2


@dataclass(frozen=True)
class AthleteProfile:
    goal: str
    level: str
    days_per_week: int
    session_minutes: int
    equipment: frozenset[str] = frozenset(EQUIPMENT)
    limitations: frozenset[str] = (
        frozenset()
    )  # articulaciones a proteger declaradas por el usuario
    disliked: frozenset[str] = frozenset()  # ids de ejercicios a evitar
    preferred: frozenset[str] = frozenset()  # ids de ejercicios preferidos
    age: int | None = None
    limitations_note: str | None = None  # texto libre del usuario; el motor lo interpreta (ver notes.py)


@dataclass(frozen=True)
class Decision:
    code: str
    message: str


@dataclass
class PlannedExercise:
    exercise_id: str
    sets: int
    reps_min: int
    reps_max: int
    rest_seconds: int
    rir: int
    role: str  # main | secondary | accessory
    justification: str


@dataclass
class PlannedSession:
    name: str
    focus: list[str]
    exercises: list[PlannedExercise] = field(default_factory=list)
    est_minutes: int = 0


@dataclass
class GeneratedPlan:
    version: str
    sessions: list[PlannedSession]
    weekly_sets: dict[str, float]
    rationale: list[Decision]
    warnings: list[str]


def load_default_catalog() -> list[ExerciseSpec]:
    """Catálogo base incluido en el paquete (también se siembra en la BD del backend)."""
    raw = json.loads(
        resources.files("trania_engines")
        .joinpath("data/exercises.json")
        .read_text("utf-8")
    )
    return [spec_from_dict(d) for d in raw["exercises"]]


def spec_from_dict(d: dict) -> ExerciseSpec:
    return ExerciseSpec(
        id=d["slug"],
        name=d["name"],
        primary=d["primary"],
        secondary=tuple(d.get("secondary", [])),
        pattern=d["pattern"],
        type=d["type"],
        equipment=tuple(d["equipment"]),
        difficulty=d["difficulty"],
        joint_stress=tuple(d.get("joint_stress", [])),
        reps_range=tuple(d["reps"]),  # type: ignore[arg-type]
        rest_seconds=d["rest_seconds"],
        rir=d["rir"],
    )
