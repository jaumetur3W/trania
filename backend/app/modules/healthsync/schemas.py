from datetime import date

from pydantic import BaseModel, Field, field_validator

# kind -> (categoría de consentimiento, mínimo, máximo)
KINDS: dict[str, tuple[str, float, float]] = {
    "weight_kg": ("body", 20, 400),
    "body_fat_pct": ("body", 2, 70),
    "lean_mass_kg": ("body", 5, 150),
    "body_water_pct": ("body", 20, 80),
    "sleep_hours": ("recovery", 0, 24),
    "resting_hr": ("recovery", 25, 220),
    "hrv_ms": ("recovery", 5, 300),
    "steps": ("activity", 0, 100_000),
    "active_kcal": ("activity", 0, 10_000),
    "calories": ("nutrition", 0, 20_000),
    "protein_g": ("nutrition", 0, 1_500),
    "carbs_g": ("nutrition", 0, 3_000),
    "fat_g": ("nutrition", 0, 1_500),
    "fiber_g": ("nutrition", 0, 500),
    "water_ml": ("nutrition", 0, 20_000),
}
CATEGORIES = ("body", "recovery", "activity", "nutrition")
SOURCES = ("healthkit", "health_connect", "csv")


class SampleIn(BaseModel):
    kind: str
    day: date
    value: float
    source: str
    device: str | None = Field(None, max_length=80)

    @field_validator("kind")
    @classmethod
    def _kind(cls, v):
        if v not in KINDS:
            raise ValueError("Tipo de dato no soportado")
        return v

    @field_validator("source")
    @classmethod
    def _source(cls, v):
        if v not in SOURCES:
            raise ValueError("Origen no válido")
        return v


class SamplesIn(BaseModel):
    samples: list[SampleIn] = Field(min_length=1, max_length=500)


class IngestOut(BaseModel):
    saved: int
    skipped_no_consent: int
    skipped_out_of_range: int
    applied_to_measurements: int


class SampleOut(BaseModel):
    kind: str
    day: date
    value: float
    source: str
    device: str | None


class ConsentOut(BaseModel):
    category: str
    granted: bool


class TargetIn(BaseModel):
    calories: int | None = Field(None, ge=500, le=10_000)
    protein_g: int | None = Field(None, ge=0, le=600)
    carbs_g: int | None = Field(None, ge=0, le=1_500)
    fat_g: int | None = Field(None, ge=0, le=500)


class TargetOut(TargetIn):
    pass


class NutritionDay(BaseModel):
    day: date
    calories: float | None
    protein_g: float | None
    carbs_g: float | None
    fat_g: float | None
    fiber_g: float | None
    water_ml: float | None


class NutritionSummary(BaseModel):
    target: TargetOut | None
    days: list[NutritionDay]
    days_logged: int
    avg_calories: float | None
    avg_protein_g: float | None
    calorie_adherence_pct: float | None  # media de lo ingerido / objetivo en los días registrados
    protein_adherence_pct: float | None
    notes: list[str]
    disclaimer: str


