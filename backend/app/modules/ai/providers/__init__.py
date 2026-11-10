from app.core.config import get_settings
from app.modules.ai.providers.base import (
    AIProviderResponse,
    AIServiceUnavailableError,
    BaseAIProvider,
)
from app.modules.ai.providers.ollama import OllamaProvider
from app.modules.ai.providers.vllm import VLLMProvider


def get_ai_provider() -> BaseAIProvider:
    """Instancia el proveedor configurado según las variables de entorno de TranIA."""
    settings = get_settings()
    if settings.ai_provider == "vllm":
        return VLLMProvider(
            base_url=settings.ai_base_url,
            model=settings.ai_model,
            api_key=settings.ai_api_key,
            timeout_seconds=settings.ai_timeout_seconds,
        )
    return OllamaProvider(
        base_url=settings.ai_base_url,
        model=settings.ai_model,
        timeout_seconds=settings.ai_timeout_seconds,
    )


__all__ = [
    "AIProviderResponse",
    "AIServiceUnavailableError",
    "BaseAIProvider",
    "OllamaProvider",
    "VLLMProvider",
    "get_ai_provider",
]
