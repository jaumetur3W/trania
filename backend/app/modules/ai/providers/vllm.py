import time
from typing import Any

import httpx

from app.modules.ai.providers.base import (
    AIProviderResponse,
    AIServiceUnavailableError,
    BaseAIProvider,
)


class VLLMProvider(BaseAIProvider):
    """Proveedor para producción con vLLM desplegado en infraestructura cloud propia con GPU."""

    name = "vllm"

    def __init__(
        self,
        base_url: str = "http://127.0.0.1:8000/v1",
        model: str = "qwen2.5:7b-instruct",
        api_key: str = "",
        timeout_seconds: float = 45.0,
        client: httpx.AsyncClient | None = None,
    ):
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.api_key = api_key
        self.timeout_seconds = timeout_seconds
        self._client = client

    def _get_client(self) -> httpx.AsyncClient:
        if self._client is not None:
            return self._client
        return httpx.AsyncClient(timeout=self.timeout_seconds)

    def _headers(self) -> dict[str, str]:
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        return headers

    async def is_healthy(self) -> bool:
        try:
            client = self._get_client()
            endpoint = "/v1/models" if not self.base_url.endswith("/v1") else "/models"
            r = await client.get(f"{self.base_url}{endpoint}", headers=self._headers(), timeout=3.0)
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
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": False,
        }

        endpoint = "/v1/chat/completions" if not self.base_url.endswith("/v1") else "/chat/completions"
        target_url = f"{self.base_url}{endpoint}"

        start_time = time.perf_counter()
        try:
            client = self._get_client()
            r = await client.post(target_url, json=payload, headers=self._headers())
            elapsed_ms = int((time.perf_counter() - start_time) * 1000)

            if r.status_code >= 400:
                raise AIServiceUnavailableError(
                    f"El servidor vLLM devolvió código de error HTTP {r.status_code}: {r.text}",
                    provider=self.name,
                    base_url=self.base_url,
                )

            data: dict[str, Any] = r.json()
            choices = data.get("choices", [])
            content = ""
            if choices and "message" in choices[0]:
                content = choices[0]["message"].get("content", "").strip()

            usage = data.get("usage", {})
            prompt_tokens = usage.get("prompt_tokens", 0)
            completion_tokens = usage.get("completion_tokens", 0)
            total_tokens = usage.get("total_tokens", prompt_tokens + completion_tokens)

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
                f"No se pudo conectar con el servidor vLLM en {self.base_url}: {exc}. "
                f"Asegúrate de que el contenedor de vLLM está en ejecución y accesible.",
                provider=self.name,
                base_url=self.base_url,
            ) from exc
