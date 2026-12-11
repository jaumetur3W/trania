import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

Category = Literal["machine", "bench", "barbell", "dumbbell", "pulley", "accessory", "other"]


class RoomIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    capacity: int = Field(gt=0, le=2000)

    @field_validator("name")
    @classmethod
    def strip_name(cls, name: str) -> str:
        name = name.strip()
        if not name:
            raise ValueError("El nombre no puede estar vacío")
        return name


class RoomUpdate(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=100)
    capacity: int | None = Field(None, gt=0, le=2000)
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def strip_name(cls, name: str | None) -> str | None:
        if name is None:
            return None
        name = name.strip()
        if not name:
            raise ValueError("El nombre no puede estar vacío")
        return name


class RoomOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    gym_id: uuid.UUID
    name: str
    capacity: int
    is_active: bool


def _http_url(value: str | None) -> str | None:
    """El enlace se pinta como <a href>: solo http(s), nunca `javascript:` ni `data:`."""
    if value is None:
        return None
    value = value.strip()
    if not value:
        return None
    if not value.lower().startswith(("http://", "https://")):
        raise ValueError("El enlace debe empezar por http:// o https://")
    return value


class EquipmentIn(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    category: Category
    room_id: uuid.UUID | None = None
    serial_number: str | None = Field(None, max_length=80)
    brand: str | None = Field(None, max_length=80)
    info_url: str | None = Field(None, max_length=500)
    notes: str | None = Field(None, max_length=2000)

    @field_validator("info_url")
    @classmethod
    def check_info_url(cls, value: str | None) -> str | None:
        return _http_url(value)

    @field_validator("name")
    @classmethod
    def strip_name(cls, name: str) -> str:
        name = name.strip()
        if not name:
            raise ValueError("El nombre no puede estar vacío")
        return name


class EquipmentUpdate(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=150)
    category: Category | None = None
    room_id: uuid.UUID | None = None
    serial_number: str | None = Field(None, max_length=80)
    brand: str | None = Field(None, max_length=80)
    info_url: str | None = Field(None, max_length=500)
    notes: str | None = Field(None, max_length=2000)
    is_active: bool | None = None

    @field_validator("info_url")
    @classmethod
    def check_info_url(cls, value: str | None) -> str | None:
        return _http_url(value)

    @field_validator("name")
    @classmethod
    def strip_name(cls, name: str | None) -> str | None:
        if name is None:
            return None
        name = name.strip()
        if not name:
            raise ValueError("El nombre no puede estar vacío")
        return name


class EquipmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    gym_id: uuid.UUID
    room_id: uuid.UUID | None
    name: str
    category: str
    status: str
    serial_number: str | None
    brand: str | None
    info_url: str | None
    notes: str | None
    is_active: bool


class ScanIn(BaseModel):
    """Contenido leído del QR de la máquina: casi siempre un enlace del fabricante."""

    content: str = Field(min_length=1, max_length=2000)


class ScanOut(BaseModel):
    """Propuesta de ficha para que el administrador la revise antes de guardar."""

    source: str                     # lo escaneado, tal cual
    info_url: str | None            # enlace normalizado (vídeos / instrucciones del fabricante)
    fetched: bool                   # ¿se pudo leer la página del fabricante?
    name: str
    brand: str | None
    category: Category
    serial_number: str | None
    notes: str | None
    confidence: dict[str, str]      # campo -> high | medium | low
    warnings: list[str]
    already_registered: bool        # ya hay un equipo activo con ese enlace en este gimnasio


class EventIn(BaseModel):
    kind: Literal["breakdown", "maintenance", "repaired"]
    description: str | None = Field(None, max_length=500)


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    equipment_id: uuid.UUID
    kind: str
    description: str | None
    created_at: datetime
