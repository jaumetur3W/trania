"""Límite de tamaño del cuerpo como middleware ASGI puro (compatible con subidas multipart)."""

import json

from app.core.config import get_settings

_MSG = {"detail": "El cuerpo de la petición supera el tamaño máximo permitido."}


async def _reject(send):
    body = json.dumps(_MSG).encode()
    await send({"type": "http.response.start", "status": 413,
                "headers": [(b"content-type", b"application/json"),
                            (b"content-length", str(len(body)).encode())]})
    await send({"type": "http.response.body", "body": body})


class RequestSizeLimitMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers = dict(scope["headers"])
        # las subidas (fotos) tienen su propio límite en el endpoint
        if headers.get(b"content-type", b"").startswith(b"multipart/form-data"):
            return await self.app(scope, receive, send)
        limit = get_settings().request_max_bytes
        try:
            if int(headers.get(b"content-length", b"0")) > limit:
                return await _reject(send)
        except ValueError:
            pass

        total = 0
        buffered: list[dict] = []
        while True:  # se lee el cuerpo (acotado) antes de pasarlo a la aplicación
            msg = await receive()
            if msg["type"] != "http.request":
                break
            total += len(msg.get("body", b""))
            if total > limit:
                return await _reject(send)
            buffered.append(msg)
            if not msg.get("more_body"):
                break
        it = iter(buffered)

        async def replay():
            try:
                return next(it)
            except StopIteration:
                return await receive()

        await self.app(scope, replay, send)
