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


class EquipmentIn(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    category: Category
    room_id: uuid.UUID | None = None
    serial_number: str | None = Field(None, max_length=80)
    notes: str | None = Field(None, max_length=2000)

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
    notes: str | None = Field(None, max_length=2000)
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


class EquipmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    gym_id: uuid.UUID
    room_id: uuid.UUID | None
    name: str
    category: str
    status: str
    serial_number: str | None
    notes: str | None
    is_active: bool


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
