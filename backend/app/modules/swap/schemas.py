import uuid

from pydantic import BaseModel


class SwapOptionsIn(BaseModel):
    exercise_log_id: uuid.UUID


class SwapOptionOut(BaseModel):
    exercise_id: uuid.UUID
    name: str
    score: int
    same_pattern: bool
    same_primary: bool
    free_weight: bool
    equipment: list[str]
    reasons: list[str]


class SwapOptionsOut(BaseModel):
    exercise_log_id: uuid.UUID
    current_exercise_id: uuid.UUID
    current_exercise_name: str
    equipment_incident: bool
    missing_equipment: list[str]
    out_of_service: list[str]  # nombres de los equipos averiados/en mantenimiento que afectan al ejercicio
    options: list[SwapOptionOut]
    engine_version: str
