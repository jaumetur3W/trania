import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class AIChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000, description="Pregunta o consulta del socio")
    conversation_id: uuid.UUID | None = Field(None, description="ID de la conversación para mantener el hilo")


class AIProposal(BaseModel):
    """Propuesta estructurada de ajuste generada por la IA para ser evaluada por los motores."""
    kind: str = Field(description="Tipo de ajuste: e.g. deload, replace_exercise, adjust_reps, adjust_sets")
    exercise_id: uuid.UUID | None = None
    exercise_name: str | None = None
    adjustment: str = Field(description="Descripción del cambio sugerido")
    rationale: str = Field(description="Justificación fisiológica o biomecánica")
    details: dict[str, Any] = Field(default_factory=dict)
    validation_status: Literal["pending", "validated", "rejected"] = "pending"
    validation_notes: str | None = None


class AIChatOut(BaseModel):
    conversation_id: uuid.UUID
    message_id: uuid.UUID
    reply: str
    proposal: AIProposal | None = None
    disclaimer: str | None = None
    model: str
    tokens_used: int
    latency_ms: int


class AIExplainRoutineIn(BaseModel):
    session_id: uuid.UUID | None = None


class AIExplainRoutineOut(BaseModel):
    explanation: str
    routine_name: str
    goal: str
    key_points: list[str]
    model: str
    tokens_used: int


class AIPlateauAnalysisIn(BaseModel):
    exercise_id: uuid.UUID


class AIPlateauAnalysisOut(BaseModel):
    exercise_name: str
    analysis: str
    facts: list[str]
    estimates: list[str]
    hypotheses: list[str]
    proposal: AIProposal | None = None
    model: str
    tokens_used: int


class AIMessageOut(BaseModel):
    id: uuid.UUID
    role: str
    content: str
    proposal: dict[str, Any] | None = None
    created_at: datetime


class AIConversationItemOut(BaseModel):
    id: uuid.UUID
    title: str
    created_at: datetime
    updated_at: datetime
    message_count: int


class AIConversationDetailOut(BaseModel):
    id: uuid.UUID
    title: str
    created_at: datetime
    updated_at: datetime
    messages: list[AIMessageOut]


class AIStatusOut(BaseModel):
    enabled: bool
    provider: str
    model: str
    base_url: str
    is_healthy: bool
    quota_used_today: int
    quota_limit_daily: int
    plan_tier: str = "free"
    plan_name: str = "Free"
    feature_allowed: bool = True
    gym_quota_used_today: int = 0
    gym_quota_limit_daily: int = 0
