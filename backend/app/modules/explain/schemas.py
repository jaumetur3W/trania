import uuid
from typing import Any

from pydantic import BaseModel


class DecisionOut(BaseModel):
    code: str
    message: str


class RoutineExplanationOut(BaseModel):
    plan_id: uuid.UUID
    routine_name: str
    goal: str
    engine_version: str
    weekly_sets: dict[str, Any]
    key_points: list[str]
    decisions: list[DecisionOut]
    warnings: list[Any]


class ExercisePlateauAnalysisOut(BaseModel):
    exercise_id: uuid.UUID
    exercise_name: str
    sessions_analyzed: int
    verdict: str  # insufficient_data | progressing | stalled | fatigue | ...
    stalled: bool
    message: str
    facts: list[str]
    estimates: list[str]
    reasons: list[str]
    confidence: str
    suggestion: dict[str, Any]
    engine_version: str
