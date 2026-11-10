import json
import re
from typing import Any

from app.modules.ai.schemas import AIProposal

PAIN_RED_FLAGS = [
    re.compile(r"\b(dolor\s+agudo|pinchazo|crujido|inflamaci[oó]n|punzante|desgarro|bloqueo\s+articular)\b", re.IGNORECASE),
    re.compile(r"\b(mareo|v[oó]mito|p[eé]rdida\s+de\s+conciencia|visi[oó]n\s+borrosa)\b", re.IGNORECASE),
]

DISCLAIMER_TEXT = (
    "Aviso de salud TranIA: Las recomendaciones de la inteligencia artificial tienen carácter deportivo y orientativo. "
    "Si experimentas dolor agudo, molestias punzantes o síntomas anormales, detén la actividad de inmediato y consulta con un profesional sanitario colegiado."
)


def check_health_red_flags(text: str) -> str | None:
    """Detecta si el mensaje del usuario incluye signos de alarma médica y devuelve el aviso correspondiente."""
    for pattern in PAIN_RED_FLAGS:
        if pattern.search(text):
            return DISCLAIMER_TEXT
    return None


def extract_structured_proposal(reply_text: str) -> tuple[str, AIProposal | None]:
    """Busca bloques JSON de propuesta emitidos por el modelo y los extrae como AIProposal."""
    proposal: AIProposal | None = None
    clean_reply = reply_text

    # Buscar bloque de código json: ```json { "proposal": ... } ```
    json_block = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", reply_text, re.DOTALL)
    candidate_json = None

    if json_block:
        candidate_json = json_block.group(1)
        # Quitar el bloque JSON de la respuesta visible si es solo la propuesta
        clean_reply = reply_text[:json_block.start()].strip() + "\n" + reply_text[json_block.end():].strip()
    else:
        # Intentar buscar { "proposal": ... } en texto libre
        standalone = re.search(r'(\{\s*"proposal"\s*:\s*\{.*?\}\s*\})', reply_text, re.DOTALL)
        if standalone:
            candidate_json = standalone.group(1)

    if candidate_json:
        try:
            parsed = json.loads(candidate_json)
            prop_data = parsed.get("proposal", parsed)
            if isinstance(prop_data, dict) and "kind" in prop_data:
                proposal = AIProposal(
                    kind=str(prop_data.get("kind", "adjustment")),
                    exercise_name=prop_data.get("exercise_name"),
                    adjustment=str(prop_data.get("adjustment", "")),
                    rationale=str(prop_data.get("rationale", "")),
                    details=prop_data.get("details", {}),
                    validation_status="pending",
                )
        except Exception:
            pass  # Si el JSON no era válido, se devuelve clean_reply sin propuesta estructurada

    return clean_reply.strip(), proposal
