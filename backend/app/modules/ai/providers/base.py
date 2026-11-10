from dataclasses import dataclass
from typing import Any, Protocol


class AIServiceUnavailableError(Exception):
    """Lanzada cuando el servidor local o cloud de modelos (Ollama/vLLM) no está disponible."""
    def __init__(self, message: str, provider: str, base_url: str):
        super().__init__(message)
        self.provider = provider
        self.base_url = base_url


@dataclass(frozen=True)
class AIProviderResponse:
    content: str
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    latency_ms: int
    model: str
    raw_response: dict[str, Any] | None = None


class BaseAIProvider(Protocol):
    name: str
    base_url: str
    model: str

    async def chat(
        self,
        messages: list[dict[str, str]],
        system_prompt: str,
        temperature: float = 0.3,
        max_tokens: int = 1024,
    ) -> AIProviderResponse:
        """Envía el contexto y mensajes al servidor del modelo y devuelve la respuesta generada."""
        ...

    async def is_healthy(self) -> bool:
        """Comprueba si el servidor de inferencia está activo y el modelo está listo."""
        ...
