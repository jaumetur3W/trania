import uuid
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.contrast import is_valid_hex_color


class BrandingBase(BaseModel):
    name: str | None = Field(default=None, max_length=150)
    short_name: str | None = Field(default=None, max_length=50)
    welcome_title: str | None = Field(default=None, max_length=150)
    welcome_subtitle: str | None = Field(default=None, max_length=300)

    primary_color: str = Field(default="#B7F529", max_length=20)
    secondary_color: str = Field(default="#27B5E8", max_length=20)
    accent_color: str = Field(default="#B7F529", max_length=20)
    background_color: str = Field(default="#101418", max_length=20)
    surface_color: str = Field(default="#17232D", max_length=20)
    surface_raised_color: str = Field(default="#1E2D39", max_length=20)
    border_color: str = Field(default="#2A3A47", max_length=20)
    text_primary_color: str = Field(default="#F4F7F8", max_length=20)
    text_secondary_color: str = Field(default="#87939C", max_length=20)
    button_primary_color: str = Field(default="#B7F529", max_length=20)
    button_primary_text_color: str = Field(default="#101418", max_length=20)
    extra_settings: dict[str, Any] = Field(default_factory=dict)

    @field_validator(
        "primary_color",
        "secondary_color",
        "accent_color",
        "background_color",
        "surface_color",
        "surface_raised_color",
        "border_color",
        "text_primary_color",
        "text_secondary_color",
        "button_primary_color",
        "button_primary_text_color",
    )
    @classmethod
    def validate_hex(cls, v: str) -> str:
        if not is_valid_hex_color(v):
            raise ValueError(f"Color HEX no válido: {v}. Debe seguir el formato #RGB o #RRGGBB.")
        return v.strip().upper()


class BrandingUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=150)
    short_name: str | None = Field(default=None, max_length=50)
    welcome_title: str | None = Field(default=None, max_length=150)
    welcome_subtitle: str | None = Field(default=None, max_length=300)

    primary_color: str | None = Field(default=None, max_length=20)
    secondary_color: str | None = Field(default=None, max_length=20)
    accent_color: str | None = Field(default=None, max_length=20)
    background_color: str | None = Field(default=None, max_length=20)
    surface_color: str | None = Field(default=None, max_length=20)
    surface_raised_color: str | None = Field(default=None, max_length=20)
    border_color: str | None = Field(default=None, max_length=20)
    text_primary_color: str | None = Field(default=None, max_length=20)
    text_secondary_color: str | None = Field(default=None, max_length=20)
    button_primary_color: str | None = Field(default=None, max_length=20)
    button_primary_text_color: str | None = Field(default=None, max_length=20)
    extra_settings: dict[str, Any] | None = None

    @field_validator(
        "primary_color",
        "secondary_color",
        "accent_color",
        "background_color",
        "surface_color",
        "surface_raised_color",
        "border_color",
        "text_primary_color",
        "text_secondary_color",
        "button_primary_color",
        "button_primary_text_color",
    )
    @classmethod
    def validate_hex_optional(cls, v: str | None) -> str | None:
        if v is not None and not is_valid_hex_color(v):
            raise ValueError(f"Color HEX no válido: {v}. Debe seguir el formato #RGB o #RRGGBB.")
        return v.strip().upper() if v else None


class BrandingStatusUpdate(BaseModel):
    is_active: bool


class BrandingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID | None = None
    gym_id: uuid.UUID | None = None
    name: str
    short_name: str | None = None
    logo_url: str | None = None
    logo_dark_url: str | None = None
    logo_light_url: str | None = None
    icon_url: str | None = None
    welcome_image_url: str | None = None
    welcome_title: str | None = None
    welcome_subtitle: str | None = None

    primary_color: str
    secondary_color: str
    accent_color: str
    background_color: str
    surface_color: str
    surface_raised_color: str
    border_color: str
    text_primary_color: str
    text_secondary_color: str
    button_primary_color: str
    button_primary_text_color: str

    is_active: bool = True
    is_custom: bool = False
    contrast_report: dict[str, Any] | None = None
    extra_settings: dict[str, Any] = Field(default_factory=dict)


class ContrastCheckIn(BaseModel):
    text_color: str
    bg_color: str


class ContrastCheckOut(BaseModel):
    ratio: float
    wcag_aa: bool
    wcag_aa_large: bool
    wcag_aaa: bool
    level: str
    warning: str | None = None
