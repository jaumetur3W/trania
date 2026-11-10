import asyncio
import uuid
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.ai import AIUsageLog
from app.models.gym import Gym

# Cuotas diarias máximas de peticiones de IA por gimnasio según su nivel de suscripción SaaS
GYM_TIER_AI_QUOTAS: dict[str, int] = {
    "free": 0,
    "pro": 500,
    "elite": 2500,
}

# Gestor de concurrencia en memoria para limitar peticiones simultáneas al motor de inferencia
_semaphore: asyncio.Semaphore | None = None
_semaphore_limit: int = 4


def _get_semaphore() -> asyncio.Semaphore:
    global _semaphore, _semaphore_limit
    settings = get_settings()
    if _semaphore is None or _semaphore_limit != settings.ai_max_concurrent_requests:
        _semaphore_limit = settings.ai_max_concurrent_requests
        _semaphore = asyncio.Semaphore(_semaphore_limit)
    return _semaphore


@asynccontextmanager
async def ai_concurrency_guard(timeout: float = 2.5):
    """Protege el servidor de inferencia evitando la saturación por peticiones simultáneas concurrentes."""
    sem = _get_semaphore()
    try:
        acquired = await asyncio.wait_for(sem.acquire(), timeout=timeout)
    except TimeoutError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "El motor de inteligencia artificial está saturado con demasiadas peticiones simultáneas. "
                "Por favor, reintenta en unos instantes."
            ),
        )
    try:
        yield
    finally:
        sem.release()


def check_ai_quotas(db: Session, gym_id: uuid.UUID, user_id: uuid.UUID) -> int:
    """Valida de forma estricta las cuotas diarias tanto a nivel de gimnasio (según plan comercial) como de usuario."""
    settings = get_settings()
    since = datetime.now(UTC) - timedelta(hours=24)

    # 1. Comprobar cuota del gimnasio según su plan commercial
    gym = db.get(Gym, gym_id)
    if gym:
        plan_tier = gym.plan_tier or "free"
        max_gym_daily = GYM_TIER_AI_QUOTAS.get(plan_tier, settings.ai_daily_quota_per_gym)

        used_gym_today = db.scalar(
            select(func.count(AIUsageLog.id)).where(
                AIUsageLog.gym_id == gym_id,
                AIUsageLog.created_at >= since,
                AIUsageLog.status == "success",
            )
        ) or 0

        if used_gym_today >= max_gym_daily:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=(
                    f"Tu gimnasio ha alcanzado el límite diario de consultas de IA para su plan {plan_tier.upper()} "
                    f"({max_gym_daily} consultas en 24h). Actualiza a un plan superior para ampliar la cuota."
                ),
            )

    # 2. Comprobar cuota del usuario individual
    used_user_today = db.scalar(
        select(func.count(AIUsageLog.id)).where(
            AIUsageLog.user_id == user_id,
            AIUsageLog.gym_id == gym_id,
            AIUsageLog.created_at >= since,
            AIUsageLog.status == "success",
        )
    ) or 0

    if used_user_today >= settings.ai_daily_quota_per_user:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Has alcanzado el límite diario de consultas de inteligencia artificial "
                f"({settings.ai_daily_quota_per_user} consultas en 24h). "
                f"Podrás continuar realizando consultas en unas horas."
            ),
        )

    return used_user_today


def check_user_ai_quota(db: Session, gym_id: uuid.UUID, user_id: uuid.UUID) -> int:
    """Función de compatibilidad: ejecuta la validación completa de cuotas."""
    return check_ai_quotas(db, gym_id, user_id)


def record_ai_usage(
    db: Session,
    gym_id: uuid.UUID,
    user_id: uuid.UUID,
    model: str,
    provider: str,
    endpoint: str,
    prompt_tokens: int = 0,
    completion_tokens: int = 0,
    total_tokens: int = 0,
    latency_ms: int = 0,
    status_str: str = "success",
) -> AIUsageLog:
    """Registra el consumo de tokens, latencia y estado (success/error) para auditoría y facturación SaaS."""
    log = AIUsageLog(
        gym_id=gym_id,
        user_id=user_id,
        model=model,
        provider=provider,
        endpoint=endpoint,
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        total_tokens=total_tokens,
        latency_ms=latency_ms,
        status=status_str,
    )
    db.add(log)
    db.flush()
    return log
