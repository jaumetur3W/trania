from functools import lru_cache
from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_INSECURE_DEFAULT_SECRET = "dev-only-insecure-secret-change-me-32bytes!!"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="TRANIA_", extra="ignore")

    env: Literal["development", "test", "staging", "production"] = "development"
    # Swagger (/docs) y /openapi.json: solo en desarrollo/test. En staging y producción quedan cerrados salvo que se active
    # a propósito con TRANIA_ENABLE_DOCS=true (p. ej. para una demo).
    enable_docs: bool | None = None
    # Prefijo bajo el que el proxy inverso publica la API (nginx quita «/trania/api» antes de llegar a Uvicorn).
    # Sin él, Swagger pediría /openapi.json en la raíz del dominio. En local se deja vacío.
    root_path: str = ""
    database_url: str = "postgresql+psycopg://trania:trania_dev_pw@127.0.0.1:5433/trania"

    # Auth. "local": TranIA emite y verifica sus propios JWT (HS256).
    # "supabase": se verifican JWT emitidos por Supabase Auth (HS256 con el JWT secret del proyecto).
    # En ambos casos el claim `sub` es users.id.
    auth_provider: Literal["local", "supabase"] = "local"
    jwt_secret: str = _INSECURE_DEFAULT_SECRET
    jwt_algorithm: str = "HS256"
    jwt_audience: str = "trania"  # Supabase usa "authenticated"
    access_token_minutes: int = 60
    login_max_attempts: int = 5
    login_window_seconds: int = 900
    login_lockout_seconds: int = 900
    login_ip_max_attempts: int = 10
    allow_self_registration: bool = True  # alta pública de usuarios sin gimnasio
    booking_window_days: int = 5  # las clases solo se pueden reservar con esta antelación máxima
    request_max_bytes: int = 10 * 1024 * 1024

    # Pagos online. "dev" = simulador local (prohibido en producción). "stripe" = Stripe Checkout.
    payment_provider: Literal["dev", "stripe"] = "dev"
    stripe_secret_key: str = ""
    stripe_webhook_secret: str = ""
    app_base_url: str = "http://localhost:5173"  # a donde vuelve el usuario tras pagar

    # Correo saliente SMTP (recuperación y avisos de cambio de contraseña).
    # Si smtp_host está vacío, el envío por SMTP queda deshabilitado.
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_from_name: str = "TranIA"
    smtp_tls: bool = True
    smtp_ssl: bool = False
    smtp_timeout_seconds: int = 10
    password_reset_ttl_minutes: int = 30

    # Fotos de perfil: carpeta fuera del repositorio y NO servida de forma pública.
    media_dir: str = "~/.local/share/trania/media"
    max_photo_bytes: int = 2 * 1024 * 1024

    # Pool de conexiones por worker de Uvicorn. Con 2 workers: 2 x (5+5) = 20 conexiones máx.
    # (PostgreSQL de 4 GB: max_connections=50, ver infra/postgres/trania-4gb.conf).
    db_pool_size: int = 5
    db_max_overflow: int = 5

    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:5175",
        "http://127.0.0.1:5175",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
        "http://localhost:8081",
        "http://127.0.0.1:8081",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        # Contenedores nativos: app de escritorio (Electron, esquema trania://) y apps de tienda (Capacitor)
        "trania://admin",
        "capacitor://localhost",
        "https://localhost",
    ]

    @property
    def docs_enabled(self) -> bool:
        if self.enable_docs is not None:
            return self.enable_docs
        return self.env in ("development", "test")

    @model_validator(mode="after")
    def _check_production(self) -> "Settings":
        if self.env in ("production", "staging") and (
            self.jwt_secret == _INSECURE_DEFAULT_SECRET or len(self.jwt_secret) < 32
        ):
            raise ValueError("TRANIA_JWT_SECRET debe definirse (>=32 caracteres) en staging y producción")
        if self.env == "production" and self.payment_provider == "dev":
            raise ValueError("TRANIA_PAYMENT_PROVIDER=dev (simulador) no está permitido en producción")
        if self.payment_provider == "stripe" and not (self.stripe_secret_key and self.stripe_webhook_secret):
            raise ValueError("Stripe requiere TRANIA_STRIPE_SECRET_KEY y TRANIA_STRIPE_WEBHOOK_SECRET")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
