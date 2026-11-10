from datetime import UTC, datetime, timedelta
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.deps import DbSession, require
from app.core.permissions import Permission
from app.core.plans_config import get_plan_definition
from app.core.tenancy import member_of
from app.models import AIConversation, AIMessage, User
from app.models.ai import AIUsageLog
from app.models.gym import Gym
from app.modules.ai.providers import get_ai_provider
from app.modules.ai.providers.base import AIServiceUnavailableError
from app.modules.ai.schemas import (
    AIChatIn,
    AIChatOut,
    AIConversationDetailOut,
    AIConversationItemOut,
    AIExplainRoutineIn,
    AIExplainRoutineOut,
    AIMessageOut,
    AIPlateauAnalysisIn,
    AIPlateauAnalysisOut,
    AIStatusOut,
)
from app.modules.ai.service import (
    analyze_exercise_plateau,
    chat_with_athlete,
    explain_active_routine,
)
from app.modules.ai.usage.limiter import GYM_TIER_AI_QUOTAS

router = APIRouter(prefix="/me/ai", tags=["ai"])


@router.get("/status", response_model=AIStatusOut)
async def get_ai_status(
    db: DbSession,
    user: User = Depends(require(Permission.WORKOUTS_SELF)),
) -> AIStatusOut:
    """Consulta el estado del motor de IA, cuota diaria y disponibilidad del servidor de inferencia."""
    settings = get_settings()
    provider = get_ai_provider()
    is_healthy = await provider.is_healthy()

    since = datetime.now(UTC) - timedelta(hours=24)
    used_today = 0
    gym_used_today = 0
    gym_limit_daily = 0
    plan_tier = "free"
    plan_name = "Free"
    feature_allowed = False

    if user.gym_id:
        gym = db.get(Gym, user.gym_id)
        if gym:
            plan_tier = gym.plan_tier or "free"
            plan_def = get_plan_definition(plan_tier)
            plan_name = plan_def.name
            feature_allowed = "intelligence" in plan_def.features
            gym_limit_daily = GYM_TIER_AI_QUOTAS.get(plan_tier, settings.ai_daily_quota_per_gym)

            gym_used_today = db.scalar(
                select(func.count(AIUsageLog.id)).where(
                    AIUsageLog.gym_id == user.gym_id,
                    AIUsageLog.created_at >= since,
                    AIUsageLog.status == "success",
                )
            ) or 0

            used_today = db.scalar(
                select(func.count(AIUsageLog.id)).where(
                    AIUsageLog.user_id == user.id,
                    AIUsageLog.gym_id == user.gym_id,
                    AIUsageLog.created_at >= since,
                    AIUsageLog.status == "success",
                )
            ) or 0

    user_quota_limit = settings.ai_daily_quota_per_user if feature_allowed else 0

    return AIStatusOut(
        enabled=settings.ai_enabled,
        provider=settings.ai_provider,
        model=settings.ai_model,
        base_url=settings.ai_base_url,
        is_healthy=is_healthy,
        quota_used_today=used_today,
        quota_limit_daily=user_quota_limit,
        plan_tier=plan_tier,
        plan_name=plan_name,
        feature_allowed=feature_allowed,
        gym_quota_used_today=gym_used_today,
        gym_quota_limit_daily=gym_limit_daily,
    )


@router.get("/conversations", response_model=list[AIConversationItemOut])
def list_my_conversations(
    db: DbSession,
    user: User = Depends(require(Permission.WORKOUTS_SELF)),
) -> list[AIConversationItemOut]:
    """Lista las conversaciones del socio autenticado dentro de su gimnasio."""
    member = member_of(db, user)
    if member is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tu cuenta de usuario no está vinculada a una ficha de socio activa.",
        )

    convs = list(
        db.scalars(
            select(AIConversation)
            .where(
                AIConversation.user_id == user.id,
                AIConversation.gym_id == member.gym_id,
            )
            .order_by(AIConversation.updated_at.desc())
        )
    )

    items = []
    for c in convs:
        count = db.scalar(
            select(func.count(AIMessage.id)).where(AIMessage.conversation_id == c.id)
        ) or 0
        items.append(
            AIConversationItemOut(
                id=c.id,
                title=c.title,
                created_at=c.created_at,
                updated_at=c.updated_at,
                message_count=count,
            )
        )
    return items


@router.get("/conversations/{conversation_id}", response_model=AIConversationDetailOut)
def get_conversation_detail(
    conversation_id: uuid.UUID,
    db: DbSession,
    user: User = Depends(require(Permission.WORKOUTS_SELF)),
) -> AIConversationDetailOut:
    """Obtiene el historial completo de mensajes de una conversación, con aislamiento IDOR estricto."""
    member = member_of(db, user)
    if member is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tu cuenta de usuario no está vinculada a una ficha de socio activa.",
        )

    conv = db.get(AIConversation, conversation_id)
    if conv is None or conv.user_id != user.id or conv.gym_id != member.gym_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversación no encontrada.",
        )

    messages = list(
        db.scalars(
            select(AIMessage)
            .where(AIMessage.conversation_id == conv.id)
            .order_by(AIMessage.created_at.asc())
        )
    )

    return AIConversationDetailOut(
        id=conv.id,
        title=conv.title,
        created_at=conv.created_at,
        updated_at=conv.updated_at,
        messages=[
            AIMessageOut(
                id=m.id,
                role=m.role,
                content=m.content,
                proposal=m.proposal,
                created_at=m.created_at,
            )
            for m in messages
        ],
    )


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_my_conversation(
    conversation_id: uuid.UUID,
    db: DbSession,
    user: User = Depends(require(Permission.WORKOUTS_SELF)),
) -> None:
    """Permite al socio eliminar una conversación y sus mensajes asociados (RGPD Art. 17)."""
    member = member_of(db, user)
    if member is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tu cuenta de usuario no está vinculada a una ficha de socio activa.",
        )

    conv = db.get(AIConversation, conversation_id)
    if conv is None or conv.user_id != user.id or conv.gym_id != member.gym_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversación no encontrada.",
        )

    db.delete(conv)
    db.commit()


@router.post("/chat", response_model=AIChatOut)
async def post_chat(
    body: AIChatIn,
    db: DbSession,
    user: User = Depends(require(Permission.WORKOUTS_SELF)),
) -> AIChatOut:
    """Envía un mensaje al asistente inteligente TranIA AI con contexto deportivo personalizado."""
    member = member_of(db, user)
    if member is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tu cuenta de usuario no está vinculada a una ficha de socio activa.",
        )
    try:
        return await chat_with_athlete(db, user, member, body)
    except AIServiceUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


@router.post("/explain-routine", response_model=AIExplainRoutineOut)
async def post_explain_routine(
    body: AIExplainRoutineIn,
    db: DbSession,
    user: User = Depends(require(Permission.WORKOUTS_SELF)),
) -> AIExplainRoutineOut:
    """Solicita a TranIA AI una explicación comprensible y fundamentada de la rutina activa."""
    member = member_of(db, user)
    if member is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tu cuenta de usuario no está vinculada a una ficha de socio activa.",
        )
    try:
        return await explain_active_routine(db, user, member, body)
    except AIServiceUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


@router.post("/analyze-plateau", response_model=AIPlateauAnalysisOut)
async def post_analyze_plateau(
    body: AIPlateauAnalysisIn,
    db: DbSession,
    user: User = Depends(require(Permission.WORKOUTS_SELF)),
) -> AIPlateauAnalysisOut:
    """Analiza posibles causas de estancamiento en un ejercicio específico según el historial de cargas."""
    member = member_of(db, user)
    if member is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tu cuenta de usuario no está vinculada a una ficha de socio activa.",
        )
    try:
        return await analyze_exercise_plateau(db, user, member, body)
    except AIServiceUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
