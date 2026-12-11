import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from trania_engines.catalog import EQUIPMENT, GOALS, JOINTS, LEVELS, MUSCLES

Goal = Literal[tuple(GOALS)]  # type: ignore[valid-type]
Level = Literal[tuple(LEVELS)]  # type: ignore[valid-type]


def _subset(values: list[str], allowed, what: str) -> list[str]:
    bad = sorted(set(values) - set(allowed))
    if bad:
        raise ValueError(f"{what} no válido(s): {', '.join(bad)}")
    return sorted(set(values))


class ExerciseIn(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    description: str | None = Field(None, max_length=2000)
    primary_muscle: str
    secondary_muscles: list[str] = Field(default_factory=list, max_length=6)
    movement_pattern: str = Field(pattern=r"^[a-z_]{2,50}$")
    exercise_type: Literal["compound", "isolation"]
    equipment: list[str] = Field(min_length=1, max_length=5)
    difficulty: int = Field(ge=1, le=3)
    joint_stress: list[str] = Field(default_factory=list)
    technique: str | None = Field(None, max_length=3000)
    common_mistakes: list[str] = Field(default_factory=list, max_length=10)
    sets_min: int = Field(2, ge=1, le=10)
    sets_max: int = Field(4, ge=1, le=10)
    reps_min: int = Field(8, ge=1, le=100)
    reps_max: int = Field(12, ge=1, le=100)
    rest_seconds: int = Field(120, ge=10, le=600)
    rir_recommended: int = Field(2, ge=0, le=5)

    @field_validator("primary_muscle")
    @classmethod
    def _m(cls, v):
        if v not in MUSCLES:
            raise ValueError("Grupo muscular no válido")
        return v

    @field_validator("secondary_muscles")
    @classmethod
    def _sm(cls, v):
        return _subset(v, MUSCLES, "Músculos")

    @field_validator("equipment")
    @classmethod
    def _eq(cls, v):
        return _subset(v, EQUIPMENT, "Equipamiento")

    @field_validator("joint_stress")
    @classmethod
    def _js(cls, v):
        return _subset(v, JOINTS, "Articulaciones")

    def model_post_init(self, _ctx) -> None:
        if self.sets_max < self.sets_min or self.reps_max < self.reps_min:
            raise ValueError("Los máximos no pueden ser menores que los mínimos")


class ExerciseUpdate(BaseModel):
    """Campos opcionales; las mismas validaciones que ExerciseIn se aplican en el router."""

    model_config = ConfigDict(extra="forbid")
    name: str | None = Field(None, min_length=2, max_length=150)
    description: str | None = None
    technique: str | None = None
    common_mistakes: list[str] | None = None
    difficulty: int | None = Field(None, ge=1, le=3)
    is_active: bool | None = None


class ExerciseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    gym_id: uuid.UUID | None
    slug: str
    name: str
    description: str | None
    primary_muscle: str
    secondary_muscles: list[str]
    movement_pattern: str
    exercise_type: str
    equipment: list[str]
    difficulty: int
    joint_stress: list[str]
    technique: str | None
    common_mistakes: list[str]
    sets_min: int
    sets_max: int
    reps_min: int
    reps_max: int
    rest_seconds: int
    rir_recommended: int
    is_active: bool
    is_custom: bool = False
    review_status: str | None = None
    repdb_id: str | None = None
    image_poses: list[str] = []
    instructions: list[str] = []
    tips: list[str] = []


class CustomExerciseIn(BaseModel):
    """Ejercicio que crea un socio: solo lo que sabe cualquiera. El resto lo completa quien lo revisa."""

    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=2, max_length=100)
    primary_muscle: str
    equipment: list[str] = Field(min_length=1, max_length=5)
    exercise_type: Literal["compound", "isolation"]
    description: str | None = Field(None, max_length=1000)

    @field_validator("name", mode="before")
    @classmethod
    def _n(cls, v):
        return " ".join(v.split()) if isinstance(v, str) else v

    @field_validator("primary_muscle")
    @classmethod
    def _m(cls, v):
        if v not in MUSCLES:
            raise ValueError("Grupo muscular no válido")
        return v

    @field_validator("equipment")
    @classmethod
    def _eq(cls, v):
        return _subset(v, EQUIPMENT, "Equipamiento")


class ExerciseProposalOut(BaseModel):
    """Propuesta pendiente tal como la ve quien revisa: sin ningún dato de su creador."""

    id: uuid.UUID
    name: str
    description: str | None
    primary_muscle: str
    equipment: list[str]
    exercise_type: str
    created_at: datetime
    same_name_count: int


class MuscleOut(BaseModel):
    code: str
    name: str


class SportProfileIn(BaseModel):
    goal: Goal
    experience_level: Level
    days_per_week: int = Field(ge=1, le=7)
    session_minutes: int = Field(ge=15, le=240)
    equipment: list[str] = Field(default_factory=lambda: list(EQUIPMENT), min_length=1)
    limitations: list[str] = Field(default_factory=list)
    limitations_note: str | None = Field(None, max_length=500)
    disliked_exercise_ids: list[uuid.UUID] = Field(default_factory=list, max_length=50)
    preferred_exercise_ids: list[uuid.UUID] = Field(default_factory=list, max_length=50)
    height_cm: float | None = Field(None, ge=80, le=250)
    weight_kg: float | None = Field(None, ge=25, le=400)
    sports_history: str | None = Field(None, max_length=1000)
    health_data_consent: bool

    @field_validator("equipment")
    @classmethod
    def _eq(cls, v):
        return _subset(v, EQUIPMENT, "Equipamiento")

    @field_validator("limitations")
    @classmethod
    def _lim(cls, v):
        return _subset(v, JOINTS, "Limitaciones")

    @field_validator("health_data_consent")
    @classmethod
    def _consent(cls, v):
        if v is not True:
            raise ValueError("Se requiere el consentimiento para tratar datos de salud")
        return v


class SportProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    member_id: uuid.UUID
    goal: str
    experience_level: str
    days_per_week: int
    session_minutes: int
    equipment: list[str]
    limitations: list[str]
    limitations_note: str | None
    disliked_exercise_ids: list[uuid.UUID]
    preferred_exercise_ids: list[uuid.UUID]
    height_cm: float | None
    weight_kg: float | None
    sports_history: str | None
    health_data_consent_at: datetime
    updated_at: datetime


class ReorderIn(BaseModel):
    """Nuevo orden de los días de la rutina: todos los ids de sus sesiones, sin repetir ni faltar ninguno."""

    session_ids: list[uuid.UUID] = Field(min_length=1, max_length=14)


class GenerateIn(BaseModel):
    name: str | None = Field(None, min_length=2, max_length=150)


class PlanExerciseOut(BaseModel):
    id: uuid.UUID
    exercise_id: uuid.UUID
    exercise_name: str
    primary_muscle: str
    position: int
    role: str
    sets: int
    reps_min: int
    reps_max: int
    rest_seconds: int
    rir_target: int
    justification: str | None


class WarmupMoveOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    name: str
    detail: str


class CardioOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    minutes: int
    intensity: str  # suave | moderada
    how: str
    options: list[str]


class PlanSessionOut(BaseModel):
    id: uuid.UUID
    day_index: int
    weekday: int | None = None  # 0 = lunes … 6 = domingo
    name: str
    focus: list[str]
    est_minutes: int
    status: str
    exercises: list[PlanExerciseOut]
    warmup: list[WarmupMoveOut] = []  # calentamiento y activación (incluido en est_minutes)
    cardio: CardioOut | None = None   # al final, con el tiempo que sobra; NO incluido en est_minutes


class ScheduleSessionIn(BaseModel):
    id: uuid.UUID
    weekday: int | None = Field(None, ge=0, le=6)


class ScheduleIn(BaseModel):
    sessions: list[ScheduleSessionIn] = Field(min_length=1, max_length=14)


class SessionExerciseIn(BaseModel):
    """Una línea de la sesión editada: `id` = ejercicio que ya estaba (conserva su historial); sin `id` = ejercicio nuevo."""
    id: uuid.UUID | None = None
    exercise_id: uuid.UUID | None = None
    sets: int = Field(ge=1, le=10)
    reps_min: int = Field(ge=1, le=100)
    reps_max: int = Field(ge=1, le=100)

    @model_validator(mode="after")
    def _check(self) -> "SessionExerciseIn":
        if self.reps_min > self.reps_max:
            raise ValueError("Las repeticiones mínimas no pueden superar a las máximas")
        if self.id is None and self.exercise_id is None:
            raise ValueError("Falta el ejercicio")
        return self


class SessionEditIn(BaseModel):
    """Edición de una sesión de la rutina: sus ejercicios (orden, series, repeticiones) y el día de la semana.
    Si `weekday` no se envía no cambia; null = sin día fijo."""
    weekday: int | None = Field(None, ge=0, le=6)
    exercises: list[SessionExerciseIn] = Field(min_length=1, max_length=14)


class PlanSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    member_id: uuid.UUID
    name: str
    goal: str
    status: str
    generator_version: str
    created_at: datetime


class PlanOut(PlanSummary):
    rationale: list[dict[str, Any]]
    warnings: list[str]
    weekly_sets: dict[str, float]
    params: dict[str, Any]
    sessions: list[PlanSessionOut]
