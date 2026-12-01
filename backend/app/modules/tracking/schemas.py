import uuid
from datetime import date, datetime
from typing import Any

from pydantic import BaseModel, Field

from app.modules.training.schemas import CardioOut, WarmupMoveOut


class SetIn(BaseModel):
    reps: int = Field(ge=1, le=100)
    weight_kg: float = Field(0, ge=0, le=1000)
    rir: int | None = Field(None, ge=0, le=10)
    rpe: float | None = Field(None, ge=1, le=10)
    is_warmup: bool = False


class SetUpdate(BaseModel):
    reps: int | None = Field(None, ge=1, le=100)
    weight_kg: float | None = Field(None, ge=0, le=1000)
    rir: int | None = Field(None, ge=0, le=10)
    rpe: float | None = Field(None, ge=1, le=10)
    is_warmup: bool | None = None


class LoadHint(BaseModel):
    """Sugerencia inmediata tras una serie: has llegado al objetivo de repeticiones, prueba más peso en la siguiente."""
    from_kg: float
    to_kg: float
    reps_min: int
    reps_max: int
    message: str


class SetOut(BaseModel):
    id: uuid.UUID
    set_number: int
    reps: int
    weight_kg: float
    rir: int | None
    rpe: float | None
    is_warmup: bool
    completed_at: datetime
    new_records: list[str] = []
    next_load_hint: LoadHint | None = None


class PastSet(BaseModel):
    reps: int
    weight_kg: float
    rir: int | None


class LastSession(BaseModel):
    on: date
    sets: list[PastSet]


class ExerciseLogOut(BaseModel):
    id: uuid.UUID
    exercise_id: uuid.UUID
    exercise_name: str
    primary_muscle: str
    substituted_for_exercise_id: uuid.UUID | None
    position: int
    target_sets: int
    reps_min: int
    reps_max: int
    rest_seconds: int
    rir_target: int
    sets: list[SetOut]
    last_session: LastSession | None
    best: dict[str, float]
    suggested_weight_kg: float | None
    suggestion_note: str | None
    # Del plan (None en entrenos libres): papel del ejercicio en la sesión y por qué lo eligió el generador
    role: str | None = None
    justification: str | None = None
    # Etiquetas de material de este ejercicio que el gimnasio tiene sin servicio (avería/mantenimiento): activa Smart Swap
    equipment_issue: list[str] = []


class RecommendationOut(BaseModel):
    id: uuid.UUID
    member_id: uuid.UUID
    exercise_id: uuid.UUID | None
    exercise_name: str | None
    kind: str
    message: str
    reasons: list[str]
    confidence: str
    details: dict[str, Any]
    status: str
    created_at: datetime


class WorkoutLogOut(BaseModel):
    id: uuid.UUID
    member_id: uuid.UUID
    session_id: uuid.UUID | None
    session_name: str
    status: str
    started_at: datetime
    finished_at: datetime | None
    feeling: int | None
    notes: str | None
    exercises: list[ExerciseLogOut]
    recommendations: list[RecommendationOut] = []
    new_records: list[str] = []
    source: str = "app"  # app | free | import
    working_sets: int = 0
    volume_kg: float = 0
    duration_seconds: int | None = None
    warmup: list[WarmupMoveOut] = []  # solo en sesiones de la rutina; orientativos, no se registran
    cardio: CardioOut | None = None


class WorkoutLogSummary(BaseModel):
    id: uuid.UUID
    session_id: uuid.UUID | None = None
    session_name: str
    status: str
    started_at: datetime
    finished_at: datetime | None
    feeling: int | None
    working_sets: int
    volume_kg: float


class StartFreeIn(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=80)
    exercise_ids: list[uuid.UUID] = Field(default_factory=list, max_length=20)


class AddExerciseIn(BaseModel):
    exercise_id: uuid.UUID


class StartIn(BaseModel):
    session_id: uuid.UUID


class FinishIn(BaseModel):
    feeling: int | None = Field(None, ge=1, le=5)
    notes: str | None = Field(None, max_length=1000)


class SubstituteIn(BaseModel):
    exercise_id: uuid.UUID


class RecordOut(BaseModel):
    exercise_id: uuid.UUID
    exercise_name: str
    kind: str
    value: float
    reps: int
    weight_kg: float
    achieved_at: datetime


class ProgressPoint(BaseModel):
    on: date
    top_weight_kg: float
    est_1rm: float | None
    volume_kg: float
    working_sets: int
