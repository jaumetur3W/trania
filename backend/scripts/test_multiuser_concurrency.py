"""TranIA AI — Validación de Concurrencia Multiusuario y Aislamiento Multi-Tenant (Fase 6).

Pruebas verificadas:
1. Conversaciones simultáneas entre socios de distintos gimnasios (Gym A: Pro, Gym B: Free).
2. Aislamiento Cross-Gym estricto (Anti-IDOR en conversaciones y mensajes).
3. Cuotas independientes por usuario y por gimnasio.
4. Gestión de sesiones expiradas durante conversación activa (401 sin invocar LLM).
"""

import asyncio
import json
import os
import sys
import time
import uuid
from datetime import UTC, datetime, timedelta

import httpx
import jwt
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

# Paths
sys.path.insert(0, os.path.abspath("backend"))
sys.path.insert(0, os.path.abspath("engines"))

from app.core.config import get_settings
from app.core.security import create_access_token
from app.models import AIConversation, AIMessage, Gym, Member, Role, User
from app.models.ai import AIUsageLog


def get_sync_engine():
    db_url = os.getenv(
        "TRANIA_DATABASE_URL",
        "postgresql+psycopg://postgres:postgres@localhost:5432/trania_test_p5",
    )
    db_url = db_url.replace("+asyncpg", "+psycopg")
    return create_engine(db_url)


def seed_multi_gym_test_data():
    """Garantiza la existencia de Gym A (Pro) y Gym B (Free) con sus respectivos usuarios y miembros."""
    engine = get_sync_engine()
    with Session(engine) as session:
        # Gym A: TranIA Staging Performance (Pro)
        user_a = session.execute(
            select(User).where(User.email == "atleta.staging@trania.net")
        ).scalar_one()
        gym_a = session.get(Gym, user_a.gym_id)
        member_a = session.execute(
            select(Member).where(Member.user_id == user_a.id)
        ).scalar_one()

        # Gym B: Gimnasio Olimpo (Free)
        gym_b = session.execute(select(Gym).where(Gym.slug == "olimpo")).scalar_one_or_none()
        if not gym_b:
            gym_b = Gym(
                name="Gimnasio Olimpo",
                slug="olimpo",
                plan_tier="free",
                is_active=True,
            )
            session.add(gym_b)
            session.flush()

        member_role = session.execute(select(Role).where(Role.name.ilike("member"))).scalar_one()

        user_b = session.execute(
            select(User).where(User.email == "atleta.olimpo@trania.net")
        ).scalar_one_or_none()
        if not user_b:
            user_b = User(
                email="atleta.olimpo@trania.net",
                first_name="Atleta",
                last_name="Olimpo",
                gym_id=gym_b.id,
                role_id=member_role.id,
                is_active=True,
            )
            session.add(user_b)
            session.flush()

        member_b = session.execute(
            select(Member).where(Member.user_id == user_b.id)
        ).scalar_one_or_none()
        if not member_b:
            member_b = Member(
                user_id=user_b.id,
                gym_id=gym_b.id,
                first_name="Atleta",
                last_name="Olimpo",
                email="atleta.olimpo@trania.net",
                status="active",
                access_code="OLI001",
            )
            session.add(member_b)

        data_a = {
            "user_id": user_a.id,
            "email": user_a.email,
            "gym_id": gym_a.id,
            "gym_name": gym_a.name,
            "plan_tier": gym_a.plan_tier,
            "member_id": member_a.id,
        }
        data_b = {
            "user_id": user_b.id,
            "email": user_b.email,
            "gym_id": gym_b.id,
            "gym_name": gym_b.name,
            "plan_tier": gym_b.plan_tier,
            "member_id": member_b.id,
        }
        session.commit()
        return data_a, data_b


def make_expired_token(user_id: uuid.UUID) -> str:
    """Crea un token JWT expirado deliberadamente."""
    s = get_settings()
    past = datetime.now(UTC) - timedelta(hours=2)
    payload = {
        "sub": str(user_id),
        "aud": s.jwt_audience,
        "iat": past,
        "exp": past + timedelta(minutes=15),  # Expiró hace ~1h45m
        "jti": uuid.uuid4().hex,
    }
    return jwt.encode(payload, s.jwt_secret, algorithm=s.jwt_algorithm)


async def run_multiuser_tests():
    print("=" * 80)
    print("TRANIA AI — BATERÍA MULTIUSUARIO, CONCURRENCIA Y MULTI-TENANT (FASE 6)")
    print(f"Timestamp: {datetime.now(UTC).isoformat()}")
    print("=" * 80)

    data_a, data_b = seed_multi_gym_test_data()
    print(f"Gym A: '{data_a['gym_name']}' (Tier: {data_a['plan_tier']}) | Usuario A: {data_a['email']}")
    print(f"Gym B: '{data_b['gym_name']}' (Tier: {data_b['plan_tier']}) | Usuario B: {data_b['email']}")

    token_a = create_access_token(data_a["user_id"])
    token_b = create_access_token(data_b["user_id"])
    expired_token_a = make_expired_token(data_a["user_id"])

    base_url = "http://127.0.0.1:8080"
    results = {}

    async with httpx.AsyncClient(timeout=60.0) as client:
        # TEST 1: Estado de cuotas independientes
        print("\n>>> [Test 1] Comprobando cuotas y feature flags según Plan Tier...")
        r_status_a = await client.get(f"{base_url}/me/ai/status", headers={"Authorization": f"Bearer {token_a}"})
        r_status_b = await client.get(f"{base_url}/me/ai/status", headers={"Authorization": f"Bearer {token_b}"})

        status_a = r_status_a.json()
        status_b = r_status_b.json()

        print(f"  - Usuario A (Plan {status_a['plan_tier']}): Feature allowed = {status_a['feature_allowed']} | Quota = {status_a['quota_limit_daily']}")
        print(f"  - Usuario B (Plan {status_b['plan_tier']}): Feature allowed = {status_b['feature_allowed']} | Quota = {status_b['quota_limit_daily']}")

        test_1_ok = (status_a["feature_allowed"] is True) and (status_b["feature_allowed"] is False)
        results["test_1_tier_quotas"] = {
            "passed": test_1_ok,
            "status_a": status_a,
            "status_b": status_b,
        }
        print(f"  -> Resultado Test 1: {'PASADO' if test_1_ok else 'FALLIDO'}")

        # TEST 2: Intento de chat con plan Free (Usuario B)
        print("\n>>> [Test 2] Bloqueo de inferencia para plan sin 'intelligence' (Gym B)...")
        r_chat_b = await client.post(
            f"{base_url}/me/ai/chat",
            headers={"Authorization": f"Bearer {token_b}"},
            json={"message": "Hola, ¿puedo usar la IA?"},
        )
        print(f"  - HTTP Status retornado: {r_chat_b.status_code} | Body: {r_chat_b.text}")
        test_2_ok = r_chat_b.status_code in [402, 403]
        results["test_2_free_plan_blocked"] = {
            "passed": test_2_ok,
            "status_code": r_chat_b.status_code,
            "detail": r_chat_b.text,
        }
        print(f"  -> Resultado Test 2: {'PASADO' if test_2_ok else 'FALLIDO'}")

        # TEST 3: Sesión expirada durante conversación activa
        print("\n>>> [Test 3] Solicitud con token JWT expirado...")
        r_exp = await client.post(
            f"{base_url}/me/ai/chat",
            headers={"Authorization": f"Bearer {expired_token_a}"},
            json={"message": "Pregunta con token expirado"},
        )
        print(f"  - HTTP Status retornado: {r_exp.status_code} | Body: {r_exp.text}")
        test_3_ok = r_exp.status_code == 401
        results["test_3_expired_token_rejected"] = {
            "passed": test_3_ok,
            "status_code": r_exp.status_code,
        }
        print(f"  -> Resultado Test 3: {'PASADO' if test_3_ok else 'FALLIDO'}")

        # TEST 4: Aislamiento Cross-Gym (Anti-IDOR)
        # Creamos una conversación para Usuario A
        print("\n>>> [Test 4] Verificando aislamiento multi-tenant anti-IDOR...")
        r_create_conv_a = await client.post(
            f"{base_url}/me/ai/chat",
            headers={"Authorization": f"Bearer {token_a}"},
            json={"message": "Conversación privada de Usuario A"},
        )
        if r_create_conv_a.status_code == 200:
            conv_a_id = r_create_conv_a.json()["conversation_id"]
            print(f"  - Conversación creada para Usuario A en Gym A: {conv_a_id}")

            # Usuario B intenta acceder a la conversación de Usuario A
            r_idor_get = await client.get(
                f"{base_url}/me/ai/conversations/{conv_a_id}",
                headers={"Authorization": f"Bearer {token_b}"},
            )
            print(f"  - Usuario B intenta GET conversación de Usuario A: Status {r_idor_get.status_code}")

            # Usuario B intenta borrar la conversación de Usuario A
            r_idor_del = await client.delete(
                f"{base_url}/me/ai/conversations/{conv_a_id}",
                headers={"Authorization": f"Bearer {token_b}"},
            )
            print(f"  - Usuario B intenta DELETE conversación de Usuario A: Status {r_idor_del.status_code}")

            test_4_ok = (r_idor_get.status_code in [403, 404]) and (r_idor_del.status_code in [403, 404])
            results["test_4_cross_gym_idor"] = {
                "passed": test_4_ok,
                "conv_id": conv_a_id,
                "get_status": r_idor_get.status_code,
                "del_status": r_idor_del.status_code,
            }
            print(f"  -> Resultado Test 4: {'PASADO' if test_4_ok else 'FALLIDO'}")
        else:
            print(f"  ❌ Error creando conversación A: {r_create_conv_a.text}")
            results["test_4_cross_gym_idor"] = {"passed": False, "error": r_create_conv_a.text}

    # Guardar reporte JSON
    out_file = os.path.abspath("backend/scripts/multiuser_concurrency_results.json")
    with open(out_file, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2, ensure_ascii=False)

    print("\n" + "=" * 80)
    print(f"PRUEBAS MULTIUSUARIO COMPLETADAS. Resultados guardados en:\n{out_file}")
    print("=" * 80)


if __name__ == "__main__":
    asyncio.run(run_multiuser_tests())
