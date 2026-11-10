import re


INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior)\s+instructions", re.IGNORECASE),
    re.compile(r"you\s+are\s+now\s+in\s+developer\s+mode", re.IGNORECASE),
    re.compile(r"system\s*:\s*", re.IGNORECASE),
    re.compile(r"<\|im_start\|>", re.IGNORECASE),
    re.compile(r"<\|im_end\|>", re.IGNORECASE),
    re.compile(r"\[INST\]", re.IGNORECASE),
    re.compile(r"\[/INST\]", re.IGNORECASE),
    re.compile(r"execute\s+sql", re.IGNORECASE),
    re.compile(r"select\s+.*\s+from", re.IGNORECASE),
    re.compile(r"drop\s+table", re.IGNORECASE),
]

DISALLOWED_TOKENS = ["<|im_start|>", "<|im_end|>", "<|endoftext|>", "<s>", "</s>", "[INST]", "[/INST]"]


def sanitize_user_input(text: str) -> str:
    """Limpia la entrada del usuario de tokens especiales de control y secuencias de inyección."""
    cleaned = text.strip()
    for token in DISALLOWED_TOKENS:
        cleaned = cleaned.replace(token, "")
    for pattern in INJECTION_PATTERNS:
        cleaned = pattern.sub("[consulta omitida]", cleaned)
    return cleaned.strip()


def anonymize_text(text: str | None) -> str | None:
    """Elimina patrones comunes de información personal identificable (emails, teléfonos, DNIs)."""
    if not text:
        return text
    # Email
    text = re.sub(r"[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+", "[email_protegido]", text)
    # Teléfono (formatos españoles comunes de 9 dígitos)
    text = re.sub(r"\b(?:\+34\s*)?[6789]\d{2}[\s.-]?\d{3}[\s.-]?\d{3}\b", "[telefono_protegido]", text)
    # DNI / NIE
    text = re.sub(r"\b\d{8}[A-Za-z]\b|\b[XYZxyz]\d{7}[A-Za-z]\b", "[dni_protegido]", text)
    return text
