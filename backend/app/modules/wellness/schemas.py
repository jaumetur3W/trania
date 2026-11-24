import uuid
from datetime import date

from pydantic import BaseModel, Field, model_validator


class MeasurementIn(BaseModel):
    measured_on: date | None = None  # por defecto hoy; no se admiten fechas futuras
    weight_kg: float | None = Field(None, ge=20, le=400)
    body_fat_pct: float | None = Field(None, ge=2, le=70)
    waist_cm: float | None = Field(None, ge=30, le=250)
    hip_cm: float | None = Field(None, ge=40, le=250)
    neck_cm: float | None = Field(None, ge=15, le=80)
    chest_cm: float | None = Field(None, ge=40, le=250)
    arm_cm: float | None = Field(None, ge=10, le=100)
    thigh_cm: float | None = Field(None, ge=20, le=150)
    notes: str | None = Field(None, max_length=300)

    @model_validator(mode="after")
    def _something(self):
        vals = [self.weight_kg, self.body_fat_pct, self.waist_cm, self.hip_cm, self.neck_cm,
                self.chest_cm, self.arm_cm, self.thigh_cm]
        if all(v is None for v in vals):
            raise ValueError("Indica al menos una medida")
        return self


class MeasurementOut(BaseModel):
    id: uuid.UUID
    measured_on: date
    weight_kg: float | None
    body_fat_pct: float | None
    waist_cm: float | None
    hip_cm: float | None
    neck_cm: float | None
    chest_cm: float | None
    arm_cm: float | None
    thigh_cm: float | None
    notes: str | None


class BodySummary(BaseModel):
    latest: MeasurementOut | None
    height_cm: float | None
    bmi: float | None
    waist_hip_ratio: float | None
    waist_height_ratio: float | None
    est_body_fat_pct: float | None  # estimación (fórmula de la Marina), solo orientativa
    weight_change_30d: float | None
    weight_trend_per_week: float | None
    trend_confidence: str | None
    goal_feedback: str
    disclaimer: str


class CheckinIn(BaseModel):
    checkin_on: date | None = None
    sleep_hours: float = Field(ge=0, le=24)
    sleep_quality: int = Field(ge=1, le=5)
    soreness: int = Field(ge=1, le=5)
    stress: int = Field(ge=1, le=5)
    energy: int = Field(ge=1, le=5)
    resting_hr: int | None = Field(None, ge=25, le=220)
    hrv_ms: int | None = Field(None, ge=5, le=300)  # si falta, se toma de lo sincronizado ese día


class CheckinOut(BaseModel):
    id: uuid.UUID
    checkin_on: date
    sleep_hours: float
    sleep_quality: int
    soreness: int
    stress: int
    energy: int
    resting_hr: int | None
    hrv_ms: int | None = None
    score: int
    band: str
    factors: list[str]
    advice: str


class AdaptationOut(BaseModel):
    status: str
    reasons: list[str]
    suggestions: list[str]
    confidence: str
    weeks: list[dict]
    e1rm_change_pct: float | None
    avg_readiness: float | None
    engine_version: str
    disclaimer: str
