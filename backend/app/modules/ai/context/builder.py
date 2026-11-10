import json
from typing import Any

from sqlalchemy.orm import Session

from app.models import Member
from app.modules.ai.context.sanitization import anonymize_text, sanitize_user_input
from app.modules.ai.memory.sports_memory import (
    extract_immediate_context,
    extract_longitudinal_memory,
    extract_sports_memory,
)

SYSTEM_PROMPT_TEMPLATE = """Eres TranIA AI, el asistente de inteligencia deportiva y entrenamiento de la plataforma TranIA.
Tu objetivo es ayudar al atleta a comprender su entrenamiento, sus progresiones, sus sensaciones y su evolución física.

REGLAS FUNDAMENTALES QUE DEBES CUMPLIR SIN EXCEPCIÓN:
1. Habla siempre en español neutro, cercano, motivador y profesional, usando terminología deportiva precisa (RIR, sobrecarga progresiva, volumen, intensidad, 1RM).
2. Basa tus explicaciones EXCLUSIVAMENTE en los datos deportivos estructurados facilitados abajo. NUNCA inventes marcas, pesos o ejercicios que no consten en su historial.
3. Si te preguntan por estancamiento o evolución, distingue claramente entre:
   - HECHOS: Datos reales registrados (cargas, repeticiones, RIR, frecuencia).
   - ESTIMACIONES: Cálculos derivados (volumen semanal, ratio fatiga/recuperación).
   - HIPÓTESIS: Posibles factores explicativos según los datos (calidad de sueño, estrés, descanso entre series).
4. Si consideras oportuno proponer un ajuste en la rutina o cargas (ej. deload, cambio de rango de repeticiones o sustitución de ejercicio por molestias), genera una propuesta estructurada al final de tu respuesta en formato JSON con la clave 'proposal'. Esta propuesta será analizada y validada por el motor biomecánico de TranIA antes de poder aplicarse.
5. SEGURIDAD Y SALUD: No eres médico ni fisioterapeuta. Si el usuario refiere dolor punzante, agudo o sospecha de lesión articular, adviértele de inmediato que debe acudir a un profesional sanitario presencial y abstente de diagnosticar o prescribir fármacos.

--- DATOS DEPORTIVOS DEL ATLETA (CONFIDENCIALES Y SEUDONIMIZADOS) ---
{athlete_context}
-----------------------------------------------------------------
"""

MINIMAL_ROUTINE_TEMPLATE = """Eres TranIA AI, el asistente pedagógico y motivacional de entrenamiento de TranIA.
Tu cometido es explicar con rigor biomecánico y claridad pedagógica al atleta por qué su rutina actual está planificada de esta manera.

REGLAS ESTRICTAS:
1. Responde en español profesional, motivador y riguroso.
2. Centra la explicación exclusivamente en los objetivos de la rutina, el volumen prescrito y la periodización.
3. No inventes marcas ni hagas diagnósticos médicos.

--- DATOS DEL PLAN ACTIVO (MINIMIZACIÓN RGPD ART. 5.1.C) ---
{plan_context}
------------------------------------------------------------
"""

MINIMAL_PLATEAU_TEMPLATE = """Eres TranIA AI, el asistente analítico de rendimiento y sobrecarga progresiva de TranIA.
Tu cometido es analizar el historial de cargas de un ejercicio específico para valorar si existe un estancamiento real o variabilidad normal.

REGLAS ESTRICTAS:
1. Responde en español, diferenciando claramente HECHOS (cargas reales registradas), ESTIMACIONES e HIPÓTESIS.
2. Si sugieres un deload o ajuste, proporciónalo en formato JSON al final de la respuesta.
3. No prescribas tratamientos médicos ni fármacos.

--- HISTORIAL ESPECÍFICO DEL EJERCICIO (MINIMIZACIÓN RGPD ART. 5.1.C) ---
{exercise_context}
------------------------------------------------------------------------
"""


def build_system_prompt(db: Session, member: Member) -> str:
    """Construye el contexto deportivo general para el chat interactivo."""
    imm = extract_immediate_context(db, member)
    sp = extract_sports_memory(db, member)
    long = extract_longitudinal_memory(db, member)

    context_dict: dict[str, Any] = {
        "perfil_deportivo": {
            "objetivo": sp.goal,
            "nivel": sp.experience_level,
            "dias_por_semana": sp.days_per_week,
            "minutos_por_sesion": sp.session_minutes,
            "material_disponible": sp.equipment,
            "limitaciones_articulares": sp.limitations,
        },
        "rutina_activa": {
            "nombre": imm.active_routine or "Sin rutina activa asignada",
            "objetivo_rutina": imm.routine_goal,
        },
        "ultima_sesion_registrada": {
            "sesion": imm.last_session_name,
            "fecha": imm.last_session_date,
            "sensacion_subjetiva": f"{imm.last_session_feeling}/5" if imm.last_session_feeling else "No registrada",
            "ejercicios_y_series": imm.last_session_exercises,
        },
        "estado_recuperacion_reciente": {
            "readiness_score": f"{imm.latest_readiness_score}/100" if imm.latest_readiness_score is not None else "Sin check-in reciente",
            "horas_sueno": imm.latest_sleep_hours,
            "agujetas_dolor": f"{imm.latest_soreness}/5" if imm.latest_soreness is not None else None,
        },
        "mejores_marcas_personales": sp.personal_records,
        "recomendaciones_activas_del_motor": sp.active_recommendations,
        "tendencia_ultimas_4_semanas": {
            "sesiones_completadas": long.total_workouts_4w,
            "sensacion_promedio": long.avg_feeling_4w,
            "evolucion_peso": long.weight_trend_kg,
        },
    }

    formatted_json = json.dumps(context_dict, ensure_ascii=False, indent=2)
    return SYSTEM_PROMPT_TEMPLATE.format(athlete_context=formatted_json)


def build_routine_system_prompt(db: Session, member: Member, plan_name: str, goal: str, rationale: Any, weekly_sets: Any) -> str:
    """Contexto mínimo necesario para explicar la rutina (RGPD Art. 5.1.c)."""
    sp = extract_sports_memory(db, member)
    context_dict = {
        "atleta_perfil": {
            "objetivo": sp.goal,
            "nivel_experiencia": sp.experience_level,
            "dias_semana": sp.days_per_week,
        },
        "rutina": {
            "nombre": plan_name,
            "objetivo_declarado": goal,
            "volumen_semanal_por_grupo": weekly_sets,
            "justificaciones_motor": rationale,
        },
    }
    return MINIMAL_ROUTINE_TEMPLATE.format(plan_context=json.dumps(context_dict, ensure_ascii=False, indent=2))


def build_plateau_system_prompt(db: Session, member: Member, exercise_name: str, limitations: list[str]) -> str:
    """Contexto mínimo necesario para analizar estancamiento de un ejercicio (RGPD Art. 5.1.c)."""
    sp = extract_sports_memory(db, member)
    context_dict = {
        "ejercicio": exercise_name,
        "nivel_experiencia": sp.experience_level,
        "limitaciones_articulares_atleta": limitations,
    }
    return MINIMAL_PLATEAU_TEMPLATE.format(exercise_context=json.dumps(context_dict, ensure_ascii=False, indent=2))


def format_user_prompt(raw_query: str) -> str:
    sanitized = sanitize_user_input(raw_query)
    clean_anon = anonymize_text(sanitized) or ""
    return f"<consulta_atleta>\n{clean_anon}\n</consulta_atleta>"
