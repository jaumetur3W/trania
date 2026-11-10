import time
from typing import Any

import httpx

from app.modules.ai.providers.base import (
    AIProviderResponse,
    AIServiceUnavailableError,
    BaseAIProvider,
)


class OllamaProvider(BaseAIProvider):
    """Proveedor para desarrollo y pruebas locales con Ollama."""

    name = "ollama"

    def __init__(
        self,
        base_url: str = "http://127.0.0.1:11434",
        model: str = "qwen2.5:7b-instruct",
        timeout_seconds: float = 45.0,
        client: httpx.AsyncClient | None = None,
    ):
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.timeout_seconds = timeout_seconds
        self._client = client

    def _get_client(self) -> httpx.AsyncClient:
        if self._client is not None:
            return self._client
        return httpx.AsyncClient(timeout=self.timeout_seconds)

    async def is_healthy(self) -> bool:
        try:
            client = self._get_client()
            r = await client.get(f"{self.base_url}/api/version", timeout=3.0)
            return r.status_code == 200
        except Exception:
            return False

    async def chat(
        self,
        messages: list[dict[str, str]],
        system_prompt: str,
        temperature: float = 0.3,
        max_tokens: int = 1024,
    ) -> AIProviderResponse:
        full_messages = [{"role": "system", "content": system_prompt}] + messages
        payload = {
            "model": self.model,
            "messages": full_messages,
            "stream": False,
            "options": {
                "temperature": temperature,
                "num_predict": max_tokens,
            },
        }

        start_time = time.perf_counter()
        try:
            client = self._get_client()
            r = await client.post(
                f"{self.base_url}/api/chat",
                json=payload,
                headers={"Content-Type": "application/json"},
            )
            elapsed_ms = int((time.perf_counter() - start_time) * 1000)

            if r.status_code >= 400:
                raise AIServiceUnavailableError(
                    f"Ollama devolvió código de error HTTP {r.status_code}: {r.text}",
                    provider=self.name,
                    base_url=self.base_url,
                )

            data: dict[str, Any] = r.json()
            content = data.get("message", {}).get("content", "").strip()
            prompt_tokens = data.get("prompt_eval_count", 0)
            completion_tokens = data.get("eval_count", 0)
            total_tokens = prompt_tokens + completion_tokens

            return AIProviderResponse(
                content=content,
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                total_tokens=total_tokens,
                latency_ms=elapsed_ms,
                model=self.model,
                raw_response=data,
            )
        except httpx.RequestError as exc:
            elapsed_ms = int((time.perf_counter() - start_time) * 1000)
            raise AIServiceUnavailableError(
                f"No se pudo conectar con el servidor Ollama en {self.base_url}: {exc}. "
                f"Asegúrate de que Ollama está en ejecución (`ollama serve`) y el modelo '{self.model}' descargado (`ollama pull {self.model}`).",
                provider=self.name,
                base_url=self.base_url,
            ) from exc
