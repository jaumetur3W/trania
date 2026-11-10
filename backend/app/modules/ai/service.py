import time
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import HTTPException
from sqlalchemy import desc, or_, select
from sqlalchemy.orm import Session
from trania_engines import progression as pg

from app.core.config import get_settings
from app.core.plans_guard import ensure_plan_feature
from app.models import (
    AIConversation,
    AIMessage,
    Exercise,
    Member,
    SportProfile,
    User,
    WorkoutLog,
    WorkoutPlan,
    WorkoutSession,
)
from app.modules.ai.context.builder import (
    build_plateau_system_prompt,
    build_routine_system_prompt,
    build_system_prompt,
    format_user_prompt,
)
from app.modules.ai.providers import get_ai_provider
from app.modules.ai.providers.base import BaseAIProvider
from app.modules.ai.schemas import (
    AIChatIn,
    AIChatOut,
    AIExplainRoutineIn,
    AIExplainRoutineOut,
    AIPlateauAnalysisIn,
    AIPlateauAnalysisOut,
    AIProposal,
)
from app.modules.ai.security.guardrails import (
    check_health_red_flags,
    extract_structured_proposal,
)
from app.modules.ai.usage.limiter import (
    ai_concurrency_guard,
    check_ai_quotas,
    record_ai_usage,
)
from app.modules.tracking.service import history_for

MAX_DIFFICULTY: dict[str, int] = {"beginner": 1, "intermediate": 2, "advanced": 3}


def validate_ai_proposal(db: Session, member: Member, proposal: AIProposal | None) -> AIProposal | None:
    """Valida la propuesta de la IA contra las reglas biomecánicas y deportivas deterministas de TranIA.
    
    Verifica:
    - Existencia en el catálogo accesible (global o exclusivo del gimnasio del socio).
    - Disponibilidad del equipamiento requerido según el perfil del atleta.
    - Ausencia de estrés en articulaciones con limitaciones o lesiones declaradas.
    - Adecuación de la dificultad técnica al nivel de experiencia del socio.
    - Límites de volumen fisiológico por sesión (máximo 5 series efectivas por ejercicio).
    """
    if proposal is None:
        return None

    # Cargar perfil deportivo del socio para contrastar restricciones
    sp = db.scalar(select(SportProfile).where(SportProfile.member_id == member.id))
    limitations = set(sp.limitations or []) if sp else set()
    equipment = set(sp.equipment or []) if sp else set()
    level = sp.experience_level if sp else "intermediate"

    # Regla 1: Las descargas (deloads) son recomendadas ante fatiga o estancamiento
    if proposal.kind == "deload":
        proposal.validation_status = "validated"
        proposal.validation_notes = (
            "Propuesta de descarga validada por el motor de autorregulación y recuperación."
        )
        return proposal

    # Regla 2: Sustitución de ejercicio con validación biomecánica completa
    if proposal.kind == "replace_exercise" and proposal.exercise_name:
        # Aislamiento multi-tenant: solo catálogo global o específico de su propio gimnasio
        stmt = (
            select(Exercise)
            .where(
                Exercise.name.ilike(f"%{proposal.exercise_name}%"),
                or_(Exercise.gym_id.is_(None), Exercise.gym_id == member.gym_id),
            )
            .limit(1)
        )
        ex = db.scalar(stmt)
        if not ex:
            proposal.validation_status = "rejected"
            proposal.validation_notes = (
                f"Rechazado: El ejercicio sugerido '{proposal.exercise_name}' no existe en la biblioteca autorizada del gimnasio."
            )
            return proposal

        # Verificar equipamiento disponible
        if equipment:
            required_eq = ex.equipment or []
            equip_ok = all(e in equipment or e == "bodyweight" for e in required_eq)
            if not equip_ok:
                missing = [e for e in required_eq if e not in equipment and e != "bodyweight"]
                proposal.validation_status = "rejected"
                proposal.validation_notes = (
                    f"Rechazado: El ejercicio '{ex.name}' requiere equipamiento no disponible ({', '.join(missing)})."
                )
                return proposal

        # Verificar limitaciones articulares y lesiones activas
        if limitations and ex.joint_stress:
            conflicts = set(ex.joint_stress) & limitations
            if conflicts:
                proposal.validation_status = "rejected"
                proposal.validation_notes = (
                    f"Rechazado por seguridad biomecánica: El ejercicio '{ex.name}' genera estrés articular en "
                    f"({', '.join(conflicts)}) contraindicado con las limitaciones registradas del socio."
                )
                return proposal

        # Verificar dificultad técnica vs nivel del socio
        max_diff = MAX_DIFFICULTY.get(level, 2)
        if ex.difficulty > max_diff:
            proposal.validation_status = "rejected"
            proposal.validation_notes = (
                f"Rechazado por complejidad técnica: '{ex.name}' (dificultad {ex.difficulty}) supera tu nivel actual ({level})."
            )
            return proposal

        # Ejercicio plenamente validado
        proposal.exercise_id = ex.id
        proposal.validation_status = "validated"
        proposal.validation_notes = (
            f"Ejercicio '{ex.name}' verificado y validado por el motor determinista: seguro para tu nivel ({level}) y limitaciones."
        )
        return proposal

    # Regla 3: Ajustes de volumen y repeticiones
    details = proposal.details or {}
    proposed_sets = details.get("sets")
    if isinstance(proposed_sets, int) and proposed_sets > 5:
        proposal.validation_status = "rejected"
        proposal.validation_notes = (
            f"Rechazado: El volumen propuesto ({proposed_sets} series) supera el umbral máximo de 5 series por ejercicio por sesión."
        )
        return proposal

    proposal.validation_status = "validated"
    proposal.validation_notes = "Ajuste de programación validado conforme a los principios de sobrecarga progresiva de TranIA."
    return proposal


async def chat_with_athlete(
    db: Session,
    user: User,
    member: Member,
    payload: AIChatIn,
    provider: BaseAIProvider | None = None,
) -> AIChatOut:
    settings = get_settings()
    if not settings.ai_enabled:
        raise HTTPException(503, "El módulo de inteligencia artificial está temporalmente desactivado.")

    if user.gym_id:
        ensure_plan_feature(db, user.gym_id, "intelligence")

    check_ai_quotas(db, member.gym_id, user.id)

    # 1. Recuperar o crear conversación con protección IDOR
    conv = None
    if payload.conversation_id:
        conv = db.get(AIConversation, payload.conversation_id)
        if conv is None or conv.user_id != user.id or conv.gym_id != member.gym_id:
            raise HTTPException(404, "Conversación no encontrada o no pertenece a tu cuenta.")
    if conv is None:
        title = payload.message[:60].strip()
        conv = AIConversation(gym_id=member.gym_id, user_id=user.id, title=title)
        db.add(conv)
        db.flush()

    # 2. Construir contexto y prompts
    system_prompt = build_system_prompt(db, member)
    disclaimer = check_health_red_flags(payload.message)

    # Historial reciente de la conversación (últimos 6 mensajes)
    past_messages = list(
        db.scalars(
            select(AIMessage)
            .where(AIMessage.conversation_id == conv.id)
            .order_by(desc(AIMessage.created_at))
            .limit(6)
        )
    )
    past_messages.reverse()

    messages = [{"role": m.role, "content": m.content} for m in past_messages]
    formatted_user_msg = format_user_prompt(payload.message)
    messages.append({"role": "user", "content": formatted_user_msg})

    # Guardar mensaje del usuario
    user_msg_row = AIMessage(
        conversation_id=conv.id,
        role="user",
        content=payload.message,
    )
    db.add(user_msg_row)
    db.flush()

    # 3. Llamar al proveedor de modelo protegido por concurrencia
    ai_prov = provider or get_ai_provider()
    start_time = time.perf_counter()
    try:
        async with ai_concurrency_guard():
            res = await ai_prov.chat(
                messages=messages,
                system_prompt=system_prompt,
                temperature=settings.ai_temperature,
                max_tokens=settings.ai_max_tokens,
            )
    except Exception as exc:
        elapsed_ms = int((time.perf_counter() - start_time) * 1000)
        record_ai_usage(
            db,
            gym_id=member.gym_id,
            user_id=user.id,
            model=settings.ai_model,
            provider=ai_prov.name,
            endpoint="chat",
            latency_ms=elapsed_ms,
            status_str="error",
        )
        db.commit()
        raise

    # 4. Extraer respuesta y propuesta estructurada
    clean_reply, raw_proposal = extract_structured_proposal(res.content)
    validated_proposal = validate_ai_proposal(db, member, raw_proposal)

    # 5. Guardar respuesta del asistente
    assistant_msg_row = AIMessage(
        conversation_id=conv.id,
        role="assistant",
        content=clean_reply,
        proposal=validated_proposal.model_dump() if validated_proposal else None,
    )
    db.add(assistant_msg_row)
    conv.updated_at = datetime.now(UTC)

    # 6. Registrar consumo y auditoría
    record_ai_usage(
        db,
        gym_id=member.gym_id,
        user_id=user.id,
        model=res.model,
        provider=ai_prov.name,
        endpoint="chat",
        prompt_tokens=res.prompt_tokens,
        completion_tokens=res.completion_tokens,
        total_tokens=res.total_tokens,
        latency_ms=res.latency_ms,
        status_str="success",
    )
    db.commit()

    return AIChatOut(
        conversation_id=conv.id,
        message_id=assistant_msg_row.id,
        reply=clean_reply,
        proposal=validated_proposal,
        disclaimer=disclaimer,
        model=res.model,
        tokens_used=res.total_tokens,
        latency_ms=res.latency_ms,
    )


async def explain_active_routine(
    db: Session,
    user: User,
    member: Member,
    payload: AIExplainRoutineIn,
    provider: BaseAIProvider | None = None,
) -> AIExplainRoutineOut:
    settings = get_settings()
    if not settings.ai_enabled:
        raise HTTPException(503, "El módulo de inteligencia artificial está temporalmente desactivado.")

    if user.gym_id:
        ensure_plan_feature(db, user.gym_id, "intelligence")

    check_ai_quotas(db, member.gym_id, user.id)

    # Aislamiento multi-tenant: rutina activa del socio en su gimnasio
    plan = db.scalar(
        select(WorkoutPlan)
        .where(
            WorkoutPlan.member_id == member.id,
            WorkoutPlan.gym_id == member.gym_id,
            WorkoutPlan.status == "active",
        )
        .limit(1)
    )
    if plan is None:
        raise HTTPException(404, "No tienes una rutina activa asignada.")

    # Contexto minimizado (RGPD Art. 5.1.c)
    system_prompt = build_routine_system_prompt(
        db=db,
        member=member,
        plan_name=plan.name,
        goal=plan.goal,
        rationale=plan.rationale,
        weekly_sets=plan.weekly_sets,
    )

    query = (
        f"Explica con claridad y rigor por qué mi rutina '{plan.name}' está organizada así, "
        f"destacando los puntos clave de volumen y progresión hacia mi objetivo de {plan.goal}."
    )

    ai_prov = provider or get_ai_provider()
    start_time = time.perf_counter()
    try:
        async with ai_concurrency_guard():
            res = await ai_prov.chat(
                messages=[{"role": "user", "content": query}],
                system_prompt=system_prompt,
                temperature=0.3,
                max_tokens=800,
            )
    except Exception as exc:
        elapsed_ms = int((time.perf_counter() - start_time) * 1000)
        record_ai_usage(
            db,
            gym_id=member.gym_id,
            user_id=user.id,
            model=settings.ai_model,
            provider=ai_prov.name,
            endpoint="explain_routine",
            latency_ms=elapsed_ms,
            status_str="error",
        )
        db.commit()
        raise

    record_ai_usage(
        db,
        gym_id=member.gym_id,
        user_id=user.id,
        model=res.model,
        provider=ai_prov.name,
        endpoint="explain_routine",
        prompt_tokens=res.prompt_tokens,
        completion_tokens=res.completion_tokens,
        total_tokens=res.total_tokens,
        latency_ms=res.latency_ms,
        status_str="success",
    )
    db.commit()

    return AIExplainRoutineOut(
        explanation=res.content,
        routine_name=plan.name,
        goal=plan.goal,
        key_points=[
            f"Diseñada específicamente para {plan.goal}",
            "Volumen optimizado por grupo muscular",
            "Periodización con sobrecarga progresiva",
        ],
        model=res.model,
        tokens_used=res.total_tokens,
    )


async def analyze_exercise_plateau(
    db: Session,
    user: User,
    member: Member,
    payload: AIPlateauAnalysisIn,
    provider: BaseAIProvider | None = None,
) -> AIPlateauAnalysisOut:
    settings = get_settings()
    if not settings.ai_enabled:
        raise HTTPException(503, "El módulo de inteligencia artificial está temporalmente desactivado.")

    if user.gym_id:
        ensure_plan_feature(db, user.gym_id, "intelligence")

    check_ai_quotas(db, member.gym_id, user.id)

    # Aislamiento multi-tenant: comprobar que el ejercicio es global o de su gimnasio
    ex = db.get(Exercise, payload.exercise_id)
    if ex is None or (ex.gym_id is not None and ex.gym_id != member.gym_id):
        raise HTTPException(404, "Ejercicio no encontrado.")

    # Recuperar las últimas 6 sesiones de este ejercicio
    hist = history_for(db, member.id, ex.id, limit=6)
    if len(hist) < 2:
        return AIPlateauAnalysisOut(
            exercise_name=ex.name,
            analysis=(
                f"Aún no hay suficiente historial registrado en {ex.name} para diagnosticar un estancamiento "
                f"(se han registrado {len(hist)} sesiones; se recomiendan al menos 3)."
            ),
            facts=[f"Sesiones registradas en el sistema: {len(hist)}"],
            estimates=[],
            hypotheses=["Continúa registrando tus series para que el motor pueda analizar tendencias."],
            proposal=None,
            model=settings.ai_model,
            tokens_used=0,
        )

    # Hechos reales estructurados
    session_facts = []
    weights = []
    for on, wl, sets, el in hist:
        top_w = max((float(s.weight_kg) for s in sets if not s.is_warmup), default=0.0)
        reps = [s.reps for s in sets if not s.is_warmup]
        weights.append(top_w)
        session_facts.append(f"{on.strftime('%Y-%m-%d')}: {top_w}kg x {reps} (Sensación: {wl.feeling or 'N/A'}/5)")

    is_stalled = len(weights) >= 3 and weights[-1] <= weights[-2] <= weights[-3]

    facts = [
        f"Historial analizado: {len(hist)} sesiones en {ex.name}",
        f"Carga máxima reciente: {weights[-1]} kg (hace 3 sesiones: {weights[-3]} kg)",
        f"Tendencia de sobrecarga: {'Estancamiento detectado (>=3 sesiones sin incremento)' if is_stalled else 'Variabilidad normal de carga'}",
    ]

    estimates = [
        f"Rango de repeticiones programado: {ex.reps_min}-{ex.reps_max} reps",
        f"Estrés articular declarado: {', '.join(ex.joint_stress) if ex.joint_stress else 'Bajo'}",
    ]

    sp = db.scalar(select(SportProfile).where(SportProfile.member_id == member.id))
    limitations = list(sp.limitations or []) if sp else []

    # Contexto minimizado (RGPD Art. 5.1.c)
    system_prompt = build_plateau_system_prompt(
        db=db,
        member=member,
        exercise_name=ex.name,
        limitations=limitations,
    )
    prompt_query = (
        f"Analiza el siguiente historial del ejercicio {ex.name}:\n"
        + "\n".join(session_facts)
        + "\n\n"
        f"Explica si hay estancamiento, las posibles causas basadas en fatiga o técnica, "
        f"y si procede sugiere una descarga (deload) o cambio temporal de rango de repeticiones."
    )

    ai_prov = provider or get_ai_provider()
    start_time = time.perf_counter()
    try:
        async with ai_concurrency_guard():
            res = await ai_prov.chat(
                messages=[{"role": "user", "content": prompt_query}],
                system_prompt=system_prompt,
                temperature=0.3,
                max_tokens=800,
            )
    except Exception as exc:
        elapsed_ms = int((time.perf_counter() - start_time) * 1000)
        record_ai_usage(
            db,
            gym_id=member.gym_id,
            user_id=user.id,
            model=settings.ai_model,
            provider=ai_prov.name,
            endpoint="analyze_plateau",
            latency_ms=elapsed_ms,
            status_str="error",
        )
        db.commit()
        raise

    clean_analysis, raw_proposal = extract_structured_proposal(res.content)
    validated_proposal = validate_ai_proposal(db, member, raw_proposal)

    hypotheses = [
        "Posible acumulación de fatiga central o local en el patrón de movimiento.",
        "Calidad del descanso o recuperación entre sesiones consecutivas.",
        "Proximidad al fallo técnico sostenida en semanas anteriores.",
    ]

    record_ai_usage(
        db,
        gym_id=member.gym_id,
        user_id=user.id,
        model=res.model,
        provider=ai_prov.name,
        endpoint="analyze_plateau",
        prompt_tokens=res.prompt_tokens,
        completion_tokens=res.completion_tokens,
        total_tokens=res.total_tokens,
        latency_ms=res.latency_ms,
        status_str="success",
    )
    db.commit()

    return AIPlateauAnalysisOut(
        exercise_name=ex.name,
        analysis=clean_analysis,
        facts=facts,
        estimates=estimates,
        hypotheses=hypotheses,
        proposal=validated_proposal,
        model=res.model,
        tokens_used=res.total_tokens,
    )
