"""Lectura de CSV de historial compatibles con Hevy y Strong. Funciones puras, sin BD ni FastAPI.

Columnas reconocidas (insensible a mayúsculas/acentos; se admiten sinónimos en español):
  fecha:      date, start_time, fecha            ejercicio: exercise name, exercise_title, exercise, ejercicio
  sesión:     workout name, title, sesion        serie:     set order, set_index, set
  peso:       weight, weight_kg, peso            reps:      reps, repeticiones
  RPE:        rpe                                tipo:      set_type (Hevy; "warmup" = calentamiento)
Fechas admitidas: ISO (2026-03-05, 2026-03-05 18:30:00), «5 Mar 2026, 18:30» (Hevy) y dd/mm/aaaa.
"""
import csv
import io
import re
import unicodedata
from dataclasses import dataclass
from datetime import datetime

MAX_ROWS = 20_000
MAX_BYTES = 2 * 1024 * 1024
LB_TO_KG = 0.45359237

_COLUMNS = {
    "date": ("date", "start_time", "starttime", "fecha"),
    "workout": ("workout name", "workout_name", "title", "sesion", "workout"),
    "exercise": ("exercise name", "exercise_title", "exercise", "ejercicio"),
    "set_order": ("set order", "set_index", "set", "serie"),
    "weight": ("weight", "weight_kg", "peso", "weight (kg)"),
    "reps": ("reps", "repeticiones", "repetitions"),
    "rpe": ("rpe",),
    "set_type": ("set_type", "set type"),
}


class CsvFormatError(ValueError):
    """El archivo no se puede interpretar (cabecera, tamaño o número de filas)."""


@dataclass(frozen=True)
class ParsedSet:
    line: int
    started_at: datetime
    workout: str
    exercise: str
    set_order: int
    weight_kg: float
    reps: int
    rpe: float | None
    is_warmup: bool


@dataclass(frozen=True)
class RowError:
    line: int
    reason: str


def normalize(text: str) -> str:
    t = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9()]+", " ", t)).strip()


_COLUMNS = {k: tuple(normalize(n) for n in v) for k, v in _COLUMNS.items()}
_DATE_FORMATS = ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%dT%H:%M:%S", "%d %b %Y, %H:%M", "%d/%m/%Y %H:%M", "%d/%m/%Y", "%Y-%m-%d")


def parse_date(raw: str) -> datetime | None:
    raw = raw.strip()
    for fmt in _DATE_FORMATS:
        try:
            return datetime.strptime(raw, fmt)
        except ValueError:
            continue
    try:
        return datetime.fromisoformat(raw.replace("Z", ""))
    except ValueError:
        return None


def _number(raw: str) -> float | None:
    raw = (raw or "").strip().replace(",", ".")
    if not raw:
        return None
    try:
        return float(raw)
    except ValueError:
        return None


def _cell(row: list[str], index: dict[str, int], key: str) -> str:
    i = index.get(key)
    return row[i].strip() if i is not None and i < len(row) else ""


def parse_history_csv(data: bytes, unit: str = "kg") -> tuple[list[ParsedSet], list[RowError]]:
    """Devuelve las series válidas y los errores por fila. `unit` = 'kg' | 'lb' (Strong exporta en la unidad de la app)."""
    if len(data) > MAX_BYTES:
        raise CsvFormatError(f"El archivo supera el máximo de {MAX_BYTES // (1024 * 1024)} MB")
    if unit not in ("kg", "lb"):
        raise CsvFormatError("La unidad debe ser 'kg' o 'lb'")
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise CsvFormatError("El archivo no está codificado en UTF-8") from None
    if not text.strip():
        raise CsvFormatError("El archivo está vacío")
    first_line = text.splitlines()[0]
    delimiter = max(",;\t", key=first_line.count)  # la cabecera no lleva comillas con separadores: es fiable
    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    header = next(reader, [])
    index: dict[str, int] = {}
    for i, name in enumerate(header):
        n = normalize(name)
        for key, names in _COLUMNS.items():
            if n in names and key not in index:
                index[key] = i
    missing = [k for k in ("date", "exercise", "weight", "reps") if k not in index]
    if missing:
        raise CsvFormatError("Faltan columnas obligatorias: " + ", ".join(missing) + " (fecha, ejercicio, peso, repeticiones)")

    sets: list[ParsedSet] = []
    errors: list[RowError] = []
    seen_orders: dict[tuple[str, str, str], int] = {}
    for line, row in enumerate(reader, start=2):
        if not any(c.strip() for c in row):
            continue
        if line - 1 > MAX_ROWS:
            raise CsvFormatError(f"El archivo supera el máximo de {MAX_ROWS} filas")

        started = parse_date(_cell(row, index, "date"))
        exercise = _cell(row, index, "exercise")
        weight = _number(_cell(row, index, "weight")) if _cell(row, index, "weight") else 0.0  # peso corporal: sin carga
        reps = _number(_cell(row, index, "reps"))
        if started is None:
            errors.append(RowError(line, f"Fecha no reconocida: «{_cell(row, index, 'date')}»"))
            continue
        if not exercise:
            errors.append(RowError(line, "Falta el nombre del ejercicio"))
            continue
        if weight is None or reps is None:
            errors.append(RowError(line, "Peso o repeticiones no numéricos"))
            continue
        if unit == "lb":
            weight = round(weight * LB_TO_KG, 2)
        if reps < 1 or reps != int(reps) or reps > 100:
            errors.append(RowError(line, "Repeticiones fuera de rango (1-100); las series por tiempo/distancia no se importan"))
            continue
        if weight < 0 or weight > 1000:
            errors.append(RowError(line, "Peso fuera de rango (0-1000 kg)"))
            continue
        rpe = _number(_cell(row, index, "rpe"))
        if rpe is not None and not 1 <= rpe <= 10:
            rpe = None  # RPE inválido: se ignora, la serie sí se importa
        workout = _cell(row, index, "workout") or "Entrenamiento importado"
        order = _number(_cell(row, index, "set_order"))
        key = (started.isoformat(), workout, normalize(exercise))
        seen_orders[key] = seen_orders.get(key, 0) + 1
        sets.append(ParsedSet(
            line=line, started_at=started, workout=workout[:80], exercise=exercise, weight_kg=round(weight, 2), reps=int(reps),
            set_order=int(order) if order is not None else seen_orders[key], rpe=rpe,
            is_warmup=normalize(_cell(row, index, "set_type")) in ("warmup", "warm up", "w"),
        ))
    if not sets and not errors:
        raise CsvFormatError("El archivo no contiene filas de datos")
    return sets, errors
