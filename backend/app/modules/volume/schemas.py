import uuid
from datetime import date

from pydantic import BaseModel


class MuscleVolumeOut(BaseModel):
    muscle: str
    label: str
    effective_sets: float
    planned_sets: float
    ratio: float | None
    band: str  # none | unplanned | low | below | on_target | above


class WeeklyVolumeOut(BaseModel):
    member_id: uuid.UUID
    week_start: date
    week_end: date
    plan_name: str | None
    mesocycle_week: int | None
    volume_factor: float
    muscles: list[MuscleVolumeOut]
    total_effective_sets: float
    total_planned_sets: float
    engine_version: str
