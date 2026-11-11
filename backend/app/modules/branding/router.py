import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select

from app.core import audit
from app.core.brand_media import AssetType, delete_brand_asset, get_brand_asset_path, save_brand_asset
from app.core.contrast import evaluate_contrast, validate_branding_accessibility
from app.core.deps import CurrentUser, DbSession, has_permission, is_superadmin
from app.core.permissions import Permission
from app.core.tenancy import can_access_gym
from app.models.branding import (
    DEFAULT_ACCENT_COLOR,
    DEFAULT_BACKGROUND_COLOR,
    DEFAULT_BORDER_COLOR,
    DEFAULT_BUTTON_COLOR,
    DEFAULT_BUTTON_TEXT_COLOR,
    DEFAULT_PRIMARY_COLOR,
    DEFAULT_SECONDARY_COLOR,
    DEFAULT_SURFACE_COLOR,
    DEFAULT_SURFACE_RAISED_COLOR,
    DEFAULT_TEXT_PRIMARY_COLOR,
    DEFAULT_TEXT_SECONDARY_COLOR,
    GymBranding,
)
from app.models.gym import Gym
from app.modules.branding.schemas import (
    BrandingOut,
    BrandingStatusUpdate,
    BrandingUpdate,
    ContrastCheckIn,
    ContrastCheckOut,
)

router = APIRouter(tags=["branding"])

DEFAULT_TRANIA_BRANDING = {
    "name": "TranIA",
    "short_name": "TranIA",
    "logo_url": None,
    "logo_dark_url": None,
    "logo_light_url": None,
    "icon_url": None,
    "welcome_image_url": None,
    "welcome_title": "TranIA Platform",
    "welcome_subtitle": "Gestión deportiva de alto rendimiento y entrenamiento inteligente",
    "primary_color": DEFAULT_PRIMARY_COLOR,
    "secondary_color": DEFAULT_SECONDARY_COLOR,
    "accent_color": DEFAULT_ACCENT_COLOR,
    "background_color": DEFAULT_BACKGROUND_COLOR,
    "surface_color": DEFAULT_SURFACE_COLOR,
    "surface_raised_color": DEFAULT_SURFACE_RAISED_COLOR,
    "border_color": DEFAULT_BORDER_COLOR,
    "text_primary_color": DEFAULT_TEXT_PRIMARY_COLOR,
    "text_secondary_color": DEFAULT_TEXT_SECONDARY_COLOR,
    "button_primary_color": DEFAULT_BUTTON_COLOR,
    "button_primary_text_color": DEFAULT_BUTTON_TEXT_COLOR,
    "is_active": True,
    "is_custom": False,
}


def _build_default_branding(gym: Gym | None = None) -> BrandingOut:
    name = gym.name if gym else "TranIA"
    report = validate_branding_accessibility(
        text_primary=DEFAULT_TEXT_PRIMARY_COLOR,
        text_secondary=DEFAULT_TEXT_SECONDARY_COLOR,
        background=DEFAULT_BACKGROUND_COLOR,
        surface=DEFAULT_SURFACE_COLOR,
        button_primary=DEFAULT_BUTTON_COLOR,
        button_primary_text=DEFAULT_BUTTON_TEXT_COLOR,
    )
    return BrandingOut(
        gym_id=gym.id if gym else None,
        name=name,
        short_name=gym.name[:20] if gym else "TranIA",
        welcome_title=f"Bienvenido a {name}" if gym else "TranIA Platform",
        welcome_subtitle=DEFAULT_TRANIA_BRANDING["welcome_subtitle"],
        primary_color=DEFAULT_PRIMARY_COLOR,
        secondary_color=DEFAULT_SECONDARY_COLOR,
        accent_color=DEFAULT_ACCENT_COLOR,
        background_color=DEFAULT_BACKGROUND_COLOR,
        surface_color=DEFAULT_SURFACE_COLOR,
        surface_raised_color=DEFAULT_SURFACE_RAISED_COLOR,
        border_color=DEFAULT_BORDER_COLOR,
        text_primary_color=DEFAULT_TEXT_PRIMARY_COLOR,
        text_secondary_color=DEFAULT_TEXT_SECONDARY_COLOR,
        button_primary_color=DEFAULT_BUTTON_COLOR,
        button_primary_text_color=DEFAULT_BUTTON_TEXT_COLOR,
        is_active=True,
        is_custom=False,
        contrast_report=report,
        extra_settings={},
    )


def _to_branding_out(branding: GymBranding, gym: Gym) -> BrandingOut:
    report = validate_branding_accessibility(
        text_primary=branding.text_primary_color,
        text_secondary=branding.text_secondary_color,
        background=branding.background_color,
        surface=branding.surface_color,
        button_primary=branding.button_primary_color,
        button_primary_text=branding.button_primary_text_color,
    )
    return BrandingOut(
        id=branding.id,
        gym_id=branding.gym_id,
        name=branding.name or gym.name,
        short_name=branding.short_name or gym.name[:20],
        logo_url=branding.logo_url,
        logo_dark_url=branding.logo_dark_url,
        logo_light_url=branding.logo_light_url,
        icon_url=branding.icon_url,
        welcome_image_url=branding.welcome_image_url,
        welcome_title=branding.welcome_title or f"Bienvenido a {gym.name}",
        welcome_subtitle=branding.welcome_subtitle or "Entrenamiento inteligente y superación personal",
        primary_color=branding.primary_color,
        secondary_color=branding.secondary_color,
        accent_color=branding.accent_color,
        background_color=branding.background_color,
        surface_color=branding.surface_color,
        surface_raised_color=branding.surface_raised_color,
        border_color=branding.border_color,
        text_primary_color=branding.text_primary_color,
        text_secondary_color=branding.text_secondary_color,
        button_primary_color=branding.button_primary_color,
        button_primary_text_color=branding.button_primary_text_color,
        is_active=branding.is_active,
        is_custom=branding.is_active,
        contrast_report=report,
        extra_settings=branding.extra_settings or {},
    )


def _get_or_create_gym_branding(db: DbSession, gym: Gym) -> GymBranding:
    branding = db.scalar(select(GymBranding).where(GymBranding.gym_id == gym.id))
    if branding is None:
        branding = GymBranding(
            gym_id=gym.id,
            name=gym.name,
            short_name=gym.name[:20],
            welcome_title=f"Bienvenido a {gym.name}",
            welcome_subtitle="Entrenamiento inteligente y superación personal",
            is_active=True,
        )
        db.add(branding)
        db.flush()
    return branding


# -----------------------------------------------------------------------------
# Endpoints públicos / usuario actual
# -----------------------------------------------------------------------------


@router.get("/me/branding", response_model=BrandingOut)
def get_my_branding(
    db: DbSession,
    user: CurrentUser,
    gym_id: uuid.UUID | None = Query(None),
) -> BrandingOut:
    """Devuelve el branding del gimnasio asociado al usuario o del gimnasio seleccionado por SUPERADMIN."""
    target_gym_id = gym_id if is_superadmin(user) and gym_id else user.gym_id
    if not target_gym_id:
        return _build_default_branding()

    gym = db.get(Gym, target_gym_id)
    if not gym or not gym.is_active:
        return _build_default_branding()

    branding = db.scalar(select(GymBranding).where(GymBranding.gym_id == gym.id))
    if not branding or not branding.is_active:
        return _build_default_branding(gym)

    return _to_branding_out(branding, gym)


@router.get("/branding/current", response_model=BrandingOut)
def get_current_branding(
    db: DbSession,
    gym_id: uuid.UUID | None = Query(None),
    slug: str | None = Query(None),
) -> BrandingOut:
    """Endpoint público para obtener el branding antes del login (por gym_id o por slug)."""
    gym: Gym | None = None
    if gym_id:
        gym = db.get(Gym, gym_id)
    elif slug:
        gym = db.scalar(select(Gym).where(Gym.slug == slug))

    if not gym or not gym.is_active:
        return _build_default_branding()

    branding = db.scalar(select(GymBranding).where(GymBranding.gym_id == gym.id))
    if not branding or not branding.is_active:
        return _build_default_branding(gym)

    return _to_branding_out(branding, gym)


@router.get("/branding/assets/{filename}")
def serve_brand_asset(filename: str):
    """Sirve de forma pública y segura un recurso multimedia de marca."""
    path, media_type = get_brand_asset_path(filename)
    return FileResponse(
        path,
        media_type=media_type,
        headers={"Cache-Control": "public, max-age=86400, immutable"},
    )


@router.post("/branding/contrast-check", response_model=ContrastCheckOut)
def check_contrast(body: ContrastCheckIn) -> dict:
    """Comprueba en tiempo real el contraste WCAG entre dos colores."""
    return evaluate_contrast(body.text_color, body.bg_color)


# -----------------------------------------------------------------------------
# Endpoints administrativos de gimnasio (White Label / Brand System)
# -----------------------------------------------------------------------------


def _check_branding_permission(user: CurrentUser, gym_id: uuid.UUID, db: DbSession) -> Gym:
    if not can_access_gym(user, gym_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Gimnasio no encontrado")
    if not (is_superadmin(user) or has_permission(user, Permission.GYMS_UPDATE_OWN)):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No tienes permiso para gestionar la personalización")
    gym = db.get(Gym, gym_id)
    if not gym or not gym.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Gimnasio no encontrado o inactivo")
    return gym


@router.get("/gyms/{gym_id}/branding", response_model=BrandingOut)
def get_gym_branding_admin(
    gym_id: uuid.UUID,
    db: DbSession,
    user: CurrentUser,
) -> BrandingOut:
    """Obtiene la configuración de personalización completa para administración."""
    gym = _check_branding_permission(user, gym_id, db)
    branding = _get_or_create_gym_branding(db, gym)
    return _to_branding_out(branding, gym)


@router.put("/gyms/{gym_id}/branding", response_model=BrandingOut)
def update_gym_branding(
    gym_id: uuid.UUID,
    body: BrandingUpdate,
    db: DbSession,
    user: CurrentUser,
) -> BrandingOut:
    """Guarda las modificaciones en la personalización visual del gimnasio."""
    gym = _check_branding_permission(user, gym_id, db)
    branding = _get_or_create_gym_branding(db, gym)

    changes = body.model_dump(exclude_unset=True)
    for field, val in changes.items():
        if val is not None:
            setattr(branding, field, val)

    audit.record(
        db,
        action="gym.branding_update",
        entity_type="gym_branding",
        entity_id=branding.id,
        actor_user_id=user.id,
        gym_id=gym.id,
        details={"fields": sorted(changes.keys())},
    )
    db.commit()
    db.refresh(branding)
    return _to_branding_out(branding, gym)


@router.post("/gyms/{gym_id}/branding/asset", response_model=BrandingOut)
def upload_gym_brand_asset(
    gym_id: uuid.UUID,
    db: DbSession,
    user: CurrentUser,
    asset_type: Annotated[str, Form()],
    file: UploadFile = File(...),
) -> BrandingOut:
    """Sube un recurso visual (logotipo, icono o imagen de bienvenida) y lo asocia al gimnasio."""
    gym = _check_branding_permission(user, gym_id, db)
    branding = _get_or_create_gym_branding(db, gym)

    valid_types = {"logo", "logo_dark", "logo_light", "icon", "welcome_image"}
    if asset_type not in valid_types:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"Tipo de recurso inválido. Permitidos: {', '.join(sorted(valid_types))}",
        )

    raw_bytes = file.file.read()
    asset_url = save_brand_asset(raw_bytes, asset_type)  # type: ignore

    # Mapeo a columna correspondiente
    field_map = {
        "logo": "logo_url",
        "logo_dark": "logo_dark_url",
        "logo_light": "logo_light_url",
        "icon": "icon_url",
        "welcome_image": "welcome_image_url",
    }
    col_name = field_map[asset_type]
    old_asset = getattr(branding, col_name, None)
    if old_asset:
        delete_brand_asset(old_asset)

    setattr(branding, col_name, asset_url)

    audit.record(
        db,
        action="gym.branding_asset_upload",
        entity_type="gym_branding",
        entity_id=branding.id,
        actor_user_id=user.id,
        gym_id=gym.id,
        details={"asset_type": asset_type, "url": asset_url},
    )
    db.commit()
    db.refresh(branding)
    return _to_branding_out(branding, gym)


@router.post("/gyms/{gym_id}/branding/reset", response_model=BrandingOut)
def reset_gym_branding(
    gym_id: uuid.UUID,
    db: DbSession,
    user: CurrentUser,
) -> BrandingOut:
    """Restaura los valores visuales predeterminados de TranIA Performance Tech."""
    gym = _check_branding_permission(user, gym_id, db)
    branding = _get_or_create_gym_branding(db, gym)

    # Eliminar ficheros subidos anteriores
    for asset in (
        branding.logo_url,
        branding.logo_dark_url,
        branding.logo_light_url,
        branding.icon_url,
        branding.welcome_image_url,
    ):
        delete_brand_asset(asset)

    branding.name = gym.name
    branding.short_name = gym.name[:20]
    branding.logo_url = None
    branding.logo_dark_url = None
    branding.logo_light_url = None
    branding.icon_url = None
    branding.welcome_image_url = None
    branding.welcome_title = f"Bienvenido a {gym.name}"
    branding.welcome_subtitle = "Entrenamiento inteligente y superación personal"
    branding.primary_color = DEFAULT_PRIMARY_COLOR
    branding.secondary_color = DEFAULT_SECONDARY_COLOR
    branding.accent_color = DEFAULT_ACCENT_COLOR
    branding.background_color = DEFAULT_BACKGROUND_COLOR
    branding.surface_color = DEFAULT_SURFACE_COLOR
    branding.surface_raised_color = DEFAULT_SURFACE_RAISED_COLOR
    branding.border_color = DEFAULT_BORDER_COLOR
    branding.text_primary_color = DEFAULT_TEXT_PRIMARY_COLOR
    branding.text_secondary_color = DEFAULT_TEXT_SECONDARY_COLOR
    branding.button_primary_color = DEFAULT_BUTTON_COLOR
    branding.button_primary_text_color = DEFAULT_BUTTON_TEXT_COLOR
    branding.is_active = True
    branding.extra_settings = {}

    audit.record(
        db,
        action="gym.branding_reset",
        entity_type="gym_branding",
        entity_id=branding.id,
        actor_user_id=user.id,
        gym_id=gym.id,
    )
    db.commit()
    db.refresh(branding)
    return _to_branding_out(branding, gym)


@router.patch("/gyms/{gym_id}/branding/status", response_model=BrandingOut)
def toggle_gym_branding_status(
    gym_id: uuid.UUID,
    body: BrandingStatusUpdate,
    db: DbSession,
    user: CurrentUser,
) -> BrandingOut:
    """Activa o desactiva la personalización de marca para los clientes del gimnasio."""
    gym = _check_branding_permission(user, gym_id, db)
    branding = _get_or_create_gym_branding(db, gym)

    branding.is_active = body.is_active
    audit.record(
        db,
        action="gym.branding_toggle",
        entity_type="gym_branding",
        entity_id=branding.id,
        actor_user_id=user.id,
        gym_id=gym.id,
        details={"is_active": body.is_active},
    )
    db.commit()
    db.refresh(branding)
    return _to_branding_out(branding, gym)
