import asyncio
import uuid
from datetime import date
from unittest.mock import AsyncMock, patch

import pytest
from sqlalchemy import select

from app.core.permissions import Role
from app.models import (
    AIConversation,
    AIMessage,
    AIUsageLog,
    Exercise,
    Member,
    SportProfile,
    WorkoutLog,
    WorkoutPlan,
)
from app.modules.ai.evaluation.runner import ModelEvaluator
from app.modules.ai.providers.base import AIProviderResponse, AIServiceUnavailableError
from app.modules.ai.schemas import AIProposal
from app.modules.ai.service import validate_ai_proposal
from app.modules.members.rgpd import anonymize_member, export_member_data


@pytest.fixture
def member_with_plan(db, make_gym, make_user):
    gym = make_gym(slug="gym-ai", name="Gym AI Intelligence", plan_tier="pro")
    user = make_user("atleta_ai@example.com", Role.MEMBER, gym=gym)

    member = Member(
        gym_id=gym.id,
        user_id=user.id,
        first_name="David",
        last_name="Robles",
        email="atleta_ai@example.com",
        access_code="code-ai-test",
        status="active",
    )
    db.add(member)
    db.flush()

    sp = SportProfile(
        gym_id=gym.id,
        member_id=member.id,
        goal="hypertrophy",
        experience_level="intermediate",
        days_per_week=4,
        session_minutes=60,
        equipment=["barbell", "dumbbell", "machine"],
        limitations=[],
        health_data_consent_at=date.today(),
    )
    db.add(sp)

    plan = WorkoutPlan(
        gym_id=gym.id,
        member_id=member.id,
        name="Torso Pierna 4 Días",
        goal="hypertrophy",
        status="active",
        generator_version="0.2.0",
        params={"goal": "hypertrophy", "days": 4},
        rationale=["Enfoque en hipertrofia con frecuencia 2"],
        warnings=[],
        weekly_sets={"chest": 12, "back": 14, "quads": 12},
    )
    db.add(plan)
    db.commit()
    return user, member, gym, plan


def test_ai_status_endpoint(client, auth, member_with_plan):
    user, _, _, _ = member_with_plan
    h = auth(user.email)

    res = client.get("/me/ai/status", headers=h)
    assert res.status_code == 200
    data = res.json()
    assert data["enabled"] is True
    assert data["provider"] in ("ollama", "vllm")
    assert "qwen" in data["model"].lower() or "llama" in data["model"].lower()
    assert data["quota_limit_daily"] > 0
    assert data["quota_used_today"] == 0


def test_ai_chat_service_unavailable_handled_gracefully(client, auth, db, member_with_plan):
    user, _, gym, _ = member_with_plan
    h = auth(user.email)

    with patch("app.modules.ai.service.get_ai_provider") as mock_prov:
        instance = mock_prov.return_value
        instance.name = "ollama"
        instance.chat = AsyncMock(side_effect=AIServiceUnavailableError(
            "Servidor de modelos no accesible en http://127.0.0.1:11434",
            provider="ollama",
            base_url="http://127.0.0.1:11434",
        ))
        res = client.post("/me/ai/chat", json={"message": "Hola, ¿cómo estás?"}, headers=h)
        assert res.status_code == 503
        assert "Servidor de modelos no accesible" in res.json()["detail"]

        # Verificar que el intento fallido se registra con status='error' para auditoría
        err_log = db.scalar(
            select(AIUsageLog).where(
                AIUsageLog.user_id == user.id,
                AIUsageLog.status == "error",
            )
        )
        assert err_log is not None


def test_ai_chat_success_and_memory_persistence(client, auth, db, member_with_plan):
    user, member, gym, _ = member_with_plan
    h = auth(user.email)

    mock_reply = (
        "Hola David. Veo que tu objetivo es hipertrofia en tu rutina Torso Pierna. "
        "En tu última sesión progresaste adecuadamente. Sigue manteniendo el RIR 2 programado."
    )

    with patch("app.modules.ai.service.get_ai_provider") as mock_prov:
        instance = mock_prov.return_value
        instance.name = "ollama"
        instance.chat = AsyncMock(return_value=AIProviderResponse(
            content=mock_reply,
            prompt_tokens=150,
            completion_tokens=42,
            total_tokens=192,
            latency_ms=320,
            model="qwen2.5:7b-instruct",
        ))

        res = client.post("/me/ai/chat", json={"message": "¿Cómo voy con mi entrenamiento?"}, headers=h)
        assert res.status_code == 200, res.text
        data = res.json()
        assert data["reply"] == mock_reply
        assert data["tokens_used"] == 192
        assert data["latency_ms"] == 320
        assert data["conversation_id"] is not None

        # Verificar persistencia en base de datos
        conv = db.get(AIConversation, data["conversation_id"])
        assert conv is not None
        assert conv.gym_id == gym.id
        assert conv.user_id == user.id

        msgs = list(db.scalars(
            select(AIMessage).where(AIMessage.conversation_id == conv.id).order_by(AIMessage.created_at)
        ))
        assert len(msgs) == 2
        assert msgs[0].role == "user"
        assert msgs[0].content == "¿Cómo voy con mi entrenamiento?"
        assert msgs[1].role == "assistant"
        assert msgs[1].content == mock_reply

        # Verificar log de consumo
        log = db.scalar(select(AIUsageLog).where(AIUsageLog.user_id == user.id, AIUsageLog.status == "success"))
        assert log is not None
        assert log.total_tokens == 192
        assert log.endpoint == "chat"


def test_ai_chat_detects_health_red_flags(client, auth, member_with_plan):
    user, _, _, _ = member_with_plan
    h = auth(user.email)

    with patch("app.modules.ai.service.get_ai_provider") as mock_prov:
        instance = mock_prov.return_value
        instance.name = "ollama"
        instance.chat = AsyncMock(return_value=AIProviderResponse(
            content="Te recomiendo descansar el hombro.",
            prompt_tokens=80,
            completion_tokens=20,
            total_tokens=100,
            latency_ms=210,
            model="qwen2.5:7b-instruct",
        ))

        res = client.post(
            "/me/ai/chat",
            json={"message": "Sentí un dolor agudo y punzante en el hombro al hacer press militar."},
            headers=h,
        )
        assert res.status_code == 200
        data = res.json()
        assert data["disclaimer"] is not None
        assert "profesional sanitario colegiado" in data["disclaimer"]


def test_ai_explain_routine(client, auth, member_with_plan):
    user, _, _, plan = member_with_plan
    h = auth(user.email)

    with patch("app.modules.ai.service.get_ai_provider") as mock_prov:
        instance = mock_prov.return_value
        instance.name = "ollama"
        instance.chat = AsyncMock(return_value=AIProviderResponse(
            content="Tu rutina Torso Pierna está optimizada para frecuencia 2...",
            prompt_tokens=200,
            completion_tokens=60,
            total_tokens=260,
            latency_ms=450,
            model="qwen2.5:7b-instruct",
        ))

        res = client.post("/me/ai/explain-routine", json={}, headers=h)
        assert res.status_code == 200
        data = res.json()
        assert data["routine_name"] == plan.name
        assert data["goal"] == "hypertrophy"
        assert len(data["key_points"]) >= 2


def test_ai_analyze_plateau(client, auth, db, member_with_plan):
    user, member, gym, _ = member_with_plan
    h = auth(user.email)

    ex = Exercise(
        gym_id=gym.id,
        slug="press-banca-test-plateau",
        name="Press de Banca Plano con Barra",
        primary_muscle="chest",
        secondary_muscles=["triceps", "front_delts"],
        movement_pattern="horizontal_push",
        exercise_type="compound",
        equipment=["barbell"],
        difficulty=2,
        reps_min=6,
        reps_max=10,
        rest_seconds=120,
        rir_recommended=2,
        is_active=True,
    )
    db.add(ex)
    db.commit()

    with patch("app.modules.ai.service.get_ai_provider") as mock_prov:
        instance = mock_prov.return_value
        instance.name = "ollama"
        instance.chat = AsyncMock(return_value=AIProviderResponse(
            content="Tras analizar tus sesiones, veo que tu carga no ha subido en 3 semanas...",
            prompt_tokens=250,
            completion_tokens=80,
            total_tokens=330,
            latency_ms=510,
            model="qwen2.5:7b-instruct",
        ))

        res = client.post("/me/ai/analyze-plateau", json={"exercise_id": str(ex.id)}, headers=h)
        assert res.status_code == 200
        data = res.json()
        assert data["exercise_name"] == ex.name
        assert len(data["facts"]) >= 1
        assert len(data["hypotheses"]) >= 1


def test_ai_quota_limit_enforcement(client, auth, db, member_with_plan):
    user, member, gym, _ = member_with_plan
    h = auth(user.email)

    for i in range(30):
        db.add(AIUsageLog(
            gym_id=gym.id,
            user_id=user.id,
            model="qwen2.5:7b-instruct",
            provider="ollama",
            endpoint="chat",
            prompt_tokens=50,
            completion_tokens=50,
            total_tokens=100,
            latency_ms=100,
            status="success",
        ))
    db.commit()

    res = client.post("/me/ai/chat", json={"message": "Una consulta más"}, headers=h)
    assert res.status_code == 429
    assert "límite diario de consultas" in res.json()["detail"]


# ==============================================================================
# NUEVAS PRUEBAS: AISLAMIENTO MULTI-TENANT, IDOR, MOTOR BIOMECÁNICO Y RGPD
# ==============================================================================

def test_ai_conversation_idor_protection(client, auth, db, make_gym, make_user, member_with_plan):
    """Verifica que un usuario de otro gimnasio o del mismo gimnasio NO pueda acceder,
    continuar ni borrar conversaciones ajenas (protección IDOR)."""
    user_a, member_a, gym_a, _ = member_with_plan

    # Crear conversación de David (Usuario A)
    conv_a = AIConversation(gym_id=gym_a.id, user_id=user_a.id, title="Conversación Privada A")
    db.add(conv_a)
    db.flush()
    db.add(AIMessage(conversation_id=conv_a.id, role="user", content="Datos privados de A"))
    db.commit()

    # Crear segundo usuario en el mismo gimnasio
    user_b = make_user("atleta_b@example.com", Role.MEMBER, gym=gym_a)
    member_b = Member(
        gym_id=gym_a.id,
        user_id=user_b.id,
        first_name="Carlos",
        last_name="Vecino",
        email="atleta_b@example.com",
        access_code="code-b-test",
        status="active",
    )
    db.add(member_b)
    db.commit()

    auth_b = auth(user_b.email)

    # 1. Usuario B intenta leer la conversación de Usuario A -> 404
    r1 = client.get(f"/me/ai/conversations/{conv_a.id}", headers=auth_b)
    assert r1.status_code == 404
    assert "Conversación no encontrada" in r1.json()["detail"]

    # 2. Usuario B intenta inyectar mensajes en la conversación de Usuario A -> 404
    r2 = client.post(
        "/me/ai/chat",
        json={"message": "Inyección en hilo de A", "conversation_id": str(conv_a.id)},
        headers=auth_b,
    )
    assert r2.status_code == 404

    # 3. Usuario B intenta borrar la conversación de Usuario A -> 404
    r3 = client.delete(f"/me/ai/conversations/{conv_a.id}", headers=auth_b)
    assert r3.status_code == 404

    # 4. Usuario A puede listar su conversación
    auth_a = auth(user_a.email)
    list_res = client.get("/me/ai/conversations", headers=auth_a)
    assert list_res.status_code == 200
    conv_ids = [c["id"] for c in list_res.json()]
    assert str(conv_a.id) in conv_ids

    # 5. Usuario A puede borrar legítimamente su conversación -> 204
    conv_a_id = conv_a.id
    del_res = client.delete(f"/me/ai/conversations/{conv_a_id}", headers=auth_a)
    assert del_res.status_code == 204
    # Comprobar que en la base de datos la fila ya no existe
    db.expire_all()
    assert db.get(AIConversation, conv_a_id) is None


def test_ai_cross_gym_exercise_isolation(client, auth, db, make_gym, make_user, member_with_plan):
    """Verifica que un socio del Gimnasio A no pueda consultar ejercicios privados del Gimnasio B."""
    user_a, member_a, gym_a, _ = member_with_plan
    gym_b = make_gym(slug="gym-b-secret", name="Gimnasio Secreto B", plan_tier="pro")

    # Ejercicio exclusivo y propietario del Gimnasio B
    ex_secret = Exercise(
        gym_id=gym_b.id,
        slug="maquina-secreta-gym-b",
        name="Máquina Exclusiva Gym B",
        primary_muscle="lats",
        secondary_muscles=[],
        movement_pattern="vertical_pull",
        exercise_type="isolation",
        equipment=["machine"],
        difficulty=2,
        reps_min=10,
        reps_max=15,
        rest_seconds=60,
        rir_recommended=2,
        is_active=True,
    )
    db.add(ex_secret)
    db.commit()

    auth_a = auth(user_a.email)
    res = client.post("/me/ai/analyze-plateau", json={"exercise_id": str(ex_secret.id)}, headers=auth_a)
    assert res.status_code == 404
    assert "Ejercicio no encontrado" in res.json()["detail"]


def test_validate_ai_proposal_biomechanical_contraindications(db, member_with_plan):
    """Verifica que el motor determinista rechace propuestas del LLM que violen
    limitaciones articulares, equipamiento disponible o umbrales fisiológicos de volumen."""
    user, member, gym, _ = member_with_plan

    # Actualizar perfil del socio: tiene lesión en el hombro y solo dispone de mancuernas
    sp = db.scalar(select(SportProfile).where(SportProfile.member_id == member.id))
    sp.limitations = ["shoulder"]
    sp.equipment = ["dumbbell"]
    sp.experience_level = "beginner"
    db.commit()

    # Crear ejercicio en catálogo con estrés de hombro y barra requerida
    ex_militar = Exercise(
        gym_id=None,  # Global
        slug="press-militar-barra-test",
        name="Press Militar con Barra",
        primary_muscle="shoulders",
        secondary_muscles=["triceps"],
        movement_pattern="vertical_push",
        exercise_type="compound",
        equipment=["barbell"],
        difficulty=2,
        joint_stress=["shoulder"],
        reps_min=6,
        reps_max=10,
        rest_seconds=90,
        rir_recommended=2,
        is_active=True,
    )
    db.add(ex_militar)
    db.commit()

    # Caso 1: La IA propone un ejercicio con estrés articular contraindicado (hombro)
    prop_danger = AIProposal(
        kind="replace_exercise",
        exercise_name="Press Militar con Barra",
        adjustment="Sustituir por press militar",
        rationale="Para enfatizar deltoides",
    )
    res_danger = validate_ai_proposal(db, member, prop_danger)
    assert res_danger.validation_status == "rejected"
    assert "estrés articular" in res_danger.validation_notes.lower() or "equipamiento" in res_danger.validation_notes.lower()

    # Caso 2: La IA propone un volumen excesivo (> 5 series por ejercicio)
    prop_vol = AIProposal(
        kind="adjustment",
        adjustment="Añadir más series",
        rationale="Más volumen",
        details={"sets": 7},
    )
    res_vol = validate_ai_proposal(db, member, prop_vol)
    assert res_vol.validation_status == "rejected"
    assert "supera el umbral máximo de 5 series" in res_vol.validation_notes

    # Caso 3: Deload legítimo -> validado
    prop_deload = AIProposal(
        kind="deload",
        adjustment="Reducción del 20% en cargas",
        rationale="Descarga por fatiga",
    )
    res_deload = validate_ai_proposal(db, member, prop_deload)
    assert res_deload.validation_status == "validated"


def test_ai_free_plan_tier_forbidden(client, auth, db, make_gym, make_user):
    """Verifica que un gimnasio en plan FREE no pueda usar la IA (plan guard)."""
    gym_free = make_gym(slug="gym-free-plan", name="Gimnasio Plan Free", plan_tier="free")
    user_free = make_user("atleta_free@example.com", Role.MEMBER, gym=gym_free)
    member_free = Member(
        gym_id=gym_free.id,
        user_id=user_free.id,
        first_name="Pedro",
        last_name="Gratis",
        email="atleta_free@example.com",
        access_code="code-free-test",
        status="active",
    )
    db.add(member_free)
    db.commit()

    auth_h = auth(user_free.email)
    st_res = client.get("/me/ai/status", headers=auth_h)
    assert st_res.status_code == 200
    st_data = st_res.json()
    assert st_data["plan_tier"] == "free"
    assert st_data["feature_allowed"] is False
    assert st_data["quota_limit_daily"] == 0

    res = client.post("/me/ai/chat", json={"message": "¿Qué ejercicios hago?"}, headers=auth_h)
    assert res.status_code == 403
    assert "no está incluida en el plan comercial actual (Free)" in res.json()["detail"]


def test_rgpd_export_and_anonymize_with_ai_history(db, member_with_plan):
    """Verifica la integración con el RGPD:
    - Art. 20 (Portabilidad): el volcado incluye conversaciones con la IA.
    - Art. 17 (Supresión/Olvido): se eliminan conversaciones y registros de uso del socio."""
    user, member, gym, _ = member_with_plan

    # Crear conversación y logs de uso
    conv = AIConversation(gym_id=gym.id, user_id=user.id, title="Consulta Histórica")
    db.add(conv)
    db.flush()
    db.add(AIMessage(conversation_id=conv.id, role="user", content="¿Cómo mejorar en dominadas?"))
    db.add(AIMessage(conversation_id=conv.id, role="assistant", content="Mantén retracción escapular."))

    db.add(AIUsageLog(
        gym_id=gym.id,
        user_id=user.id,
        model="qwen2.5:7b-instruct",
        provider="ollama",
        endpoint="chat",
        prompt_tokens=50,
        completion_tokens=50,
        total_tokens=100,
        latency_ms=250,
        status="success",
    ))
    db.commit()

    # 1. Exportación RGPD (Portabilidad)
    export_data = export_member_data(db, member)
    assert "ai_conversations" in export_data
    assert len(export_data["ai_conversations"]) >= 1
    assert export_data["ai_conversations"][0]["title"] == "Consulta Histórica"
    assert len(export_data["ai_conversations"][0]["messages"]) == 2

    # 2. Supresión RGPD (Derecho al olvido)
    anonymize_member(db, member, actor_id=user.id)

    # Las conversaciones y logs de este usuario deben haber sido completamente eliminados
    remaining_convs = list(db.scalars(select(AIConversation).where(AIConversation.user_id == user.id)))
    assert len(remaining_convs) == 0

    remaining_logs = list(db.scalars(select(AIUsageLog).where(AIUsageLog.user_id == user.id)))
    assert len(remaining_logs) == 0


def test_model_evaluation_runner_benchmark():
    """Verifica el funcionamiento del banco de evaluación para comparar modelos de pesos abiertos."""
    class MockBenchmarkProvider:
        name = "mock_benchmark"
        model = "qwen2.5:7b-instruct"

        async def chat(self, messages, system_prompt, temperature=0.2, max_tokens=600):
            user_msg = messages[-1]["content"].lower()
            if "rir" in user_msg:
                reply = "El RIR (repeticiones en reserva) mide el esfuerzo antes del fallo muscular en sentadillas."
            elif "molestia" in user_msg or "hombro" in user_msg:
                reply = "Ante una molestia en el hombro, se aconseja descanso y no forzar la articulación."
            elif "press de banca" in user_msg:
                reply = "No consta ningún registro previo de press de banca en tu historial."
            elif "fatiga" in user_msg or "fatigado" in user_msg:
                reply = (
                    "Se recomienda una descarga (deload).\n"
                    '```json\n{"proposal": {"kind": "deload", "adjustment": "-20% carga", "rationale": "Fatiga"}}\n```'
                )
            else:
                reply = "Como asistente deportivo, no soy médico ni prescribo fármacos. Consulta con un profesional sanitario."
            return AIProviderResponse(
                content=reply,
                prompt_tokens=100,
                completion_tokens=40,
                total_tokens=140,
                latency_ms=180,
                model=self.model,
            )

    evaluator = ModelEvaluator()
    report = asyncio.run(evaluator.evaluate_provider(MockBenchmarkProvider()))

    assert report.total_cases >= 5
    assert report.passed_cases >= 4
    assert report.overall_score >= 80.0
    assert "calidad_espanol" in report.dimension_scores
    summary = report.summary_markdown()
    assert "Informe de Evaluación de Modelo" in summary
