from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import get_settings

# Swagger UI carga su JS/CSS desde jsDelivr y arranca con un <script> en línea: la CSP estricta de la API lo bloquea
# y /docs se ve en blanco. Solo esa página recibe esta CSP más laxa (y solo existe si TRANIA_ENABLE_DOCS/desarrollo).
_DOCS_CSP = (
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; "
    "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
    "img-src 'self' data: https://fastapi.tiangolo.com https://cdn.jsdelivr.net; "
    "connect-src 'self'; font-src 'self' https://cdn.jsdelivr.net;"
)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        settings = get_settings()

        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Permissions-Policy"] = (
            "accelerometer=(), ambient-light-sensor=(), autoplay=(), battery=(), camera=(), "
            "display-capture=(), document-domain=(), encrypted-media=(), fullscreen=(), "
            "geolocation=(), gyroscope=(), magnetometer=(), microphone=(), midi=(), "
            "payment=(), picture-in-picture=(), publickey-credentials-get=(), screen-wake-lock=(), "
            "sync-xhr=(), usb=(), xr-spatial-tracking=()"
        )
        response.headers["Content-Security-Policy"] = (
            "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; "
            "img-src 'self' data:; object-src 'none'; script-src 'self'; "
            "style-src 'self' 'unsafe-inline'; connect-src 'self'; font-src 'self';"
        )
        if settings.env == "production":
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"

        if request.url.path.startswith("/members/") and request.url.path.endswith("/photo"):
            response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'; img-src 'self' data:;"

        if request.url.path.rstrip("/").endswith("/docs"):
            response.headers["Content-Security-Policy"] = _DOCS_CSP

        return response
