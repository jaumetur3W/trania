from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import __version__
from app.core.body_limit import RequestSizeLimitMiddleware
from app.core.config import get_settings
from app.core.rate_limit import login_limiter
from app.core.security_headers import SecurityHeadersMiddleware
from app.modules.access.router import router as access_router
from app.modules.auth.router import router as auth_router
from app.modules.branding import branding_router
from app.modules.checkout.router import router as checkout_router
from app.modules.dashboard.router import router as dashboard_router
from app.modules.employees.router import router as employees_router
from app.modules.explain.router import router as explain_router
from app.modules.facilities.router import router as facilities_router
from app.modules.gyms.router import router as gyms_router
from app.modules.health.router import router as health_router
from app.modules.healthsync.router import router as healthsync_router
from app.modules.members.photo import router as photo_router
from app.modules.members.router import me_router
from app.modules.members.router import router as members_router
from app.modules.memberships.router import router as memberships_router
from app.modules.mygyms.router import router as mygyms_router
from app.modules.onboarding.router import router as onboarding_router
from app.modules.payments.router import router as payments_router
from app.modules.personal.router import router as personal_router
from app.modules.plans.router import router as plans_router
from app.modules.platform.router import router as platform_router
from app.modules.portability.router import router as portability_router
from app.modules.reconciliation.router import router as reconciliation_router
from app.modules.scheduling.router import router as scheduling_router
from app.modules.swap.router import router as swap_router
from app.modules.tracking.router import router as tracking_router
from app.modules.training.custom import router as custom_exercises_router
from app.modules.training.exercises import router as exercises_router
from app.modules.training.plans import router as plans_wk_router
from app.modules.training.profile import router as sport_router
from app.modules.users.router import router as users_router
from app.modules.volume.router import router as volume_router
from app.modules.wellness.router import router as wellness_router


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    login_limiter.clear()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    docs = settings.docs_enabled
    app = FastAPI(
        title="TranIA API",
        version=__version__,
        lifespan=lifespan,
        docs_url="/docs" if docs else None,
        openapi_url="/openapi.json" if docs else None,
        redoc_url=None,
        root_path=settings.root_path,
    )

    app.add_middleware(RequestSizeLimitMiddleware)
    cors_kwargs = {
        "allow_origins": settings.cors_origins,
        "allow_credentials": False,
        "allow_methods": ["*"],
        "allow_headers": ["*"],
    }
    if settings.env != "production":
        # Permite abrir el frontend de desarrollo desde otro dispositivo de la LAN.
        cors_kwargs["allow_origin_regex"] = r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$"
    app.add_middleware(CORSMiddleware, **cors_kwargs)
    app.add_middleware(SecurityHeadersMiddleware)
    for r in (reconciliation_router, me_router, health_router, auth_router, gyms_router, users_router, members_router, employees_router,
              plans_router, memberships_router, payments_router, facilities_router,
              scheduling_router, access_router, dashboard_router, checkout_router, exercises_router, sport_router,
              plans_wk_router, photo_router, tracking_router, onboarding_router, wellness_router, healthsync_router, explain_router, swap_router, volume_router, portability_router, personal_router, mygyms_router, branding_router, platform_router, custom_exercises_router):
        app.include_router(r)
    return app


app = create_app()
