"""Calentamiento con activación y cardio final de cada sesión. Determinista y sin cargas.

- El calentamiento ocupa los minutos que la duración estimada ya reserva (`timing.WARMUP_MINUTES`): subir pulsaciones,
  activar las zonas que se van a entrenar y hacer series de aproximación.
- El cardio va al final y solo usa el tiempo que sobra respecto al que pidió la persona: nunca alarga la sesión ni quita
  series de fuerza. Siempre es continuo (suave o moderado), sin intervalos intensos.
- Se descartan los movimientos que cargan una articulación declarada como limitada. Con avisos médicos en las notas no se
  propone cardio. Nada de esto cuenta como series, volumen ni progresión.
"""

from __future__ import annotations

from collections.abc import Collection
from dataclasses import dataclass

from .timing import WARMUP_MINUTES

CARDIO_STEP_MINUTES = 5
MAX_CARDIO_MINUTES = {"strength": 15, "hypertrophy": 20, "fat_loss": 30, "reconditioning": 25, "maintenance": 25}
MAX_ACTIVATIONS = 3

LOWER = frozenset({"quads", "hamstrings", "glutes", "calves"})
CORE = frozenset({"abs", "lower_back"})


@dataclass(frozen=True)
class Move:
    name: str
    detail: str
    joints: frozenset[str] = frozenset()  # articulaciones que carga


@dataclass(frozen=True)
class Cardio:
    minutes: int
    intensity: str  # suave | moderada
    how: str
    options: tuple[str, ...]


def _m(name: str, detail: str, *joints: str) -> Move:
    return Move(name, detail, frozenset(joints))


# De mayor a menor preferencia; se descartan las que cargan una zona limitada.
_CARDIO = (
    _m("Bicicleta estática", "", "knee"),
    _m("Caminar a paso ligero", "", "knee", "hip"),
    _m("Elíptica", "", "knee", "hip"),
    _m("Ergómetro de brazos", "", "shoulder", "elbow", "wrist"),
    _m("Remo ergómetro", "", "knee", "hip", "lower_back", "shoulder"),
)
_ACTIVATION: dict[str, tuple[Move, ...]] = {
    "upper": (
        _m("Círculos de brazos", "10 hacia delante y 10 hacia atrás", "shoulder"),
        _m("Retracción escapular de pie", "2 × 12, juntando las escápulas sin subir los hombros"),
        _m("Flexiones inclinadas contra un banco o la pared", "1 × 10 sin llegar al fallo", "shoulder", "wrist", "elbow"),
        _m("Rotaciones de tronco de pie", "10 por lado, sin forzar el recorrido", "lower_back"),
    ),
    "lower": (
        _m("Puente de glúteo en el suelo", "2 × 12", "lower_back"),
        _m("Sentadillas sin peso", "1 × 12, hasta donde sea cómodo", "knee", "hip"),
        _m("Balanceos de pierna", "10 por lado, delante-detrás, con apoyo", "hip"),
        _m("Movilidad de tobillo contra la pared", "10 por lado"),
    ),
    "core": (
        _m("Dead bug", "1 × 8 por lado, lento"),
        _m("Perro-pájaro", "1 × 8 por lado", "wrist", "knee"),
    ),
}
_BREATHING = _m("Respiración abdominal y movilidad suave", "1 minuto, sin dolor")


def _allowed(moves: tuple[Move, ...], limitations: Collection[str]) -> list[Move]:
    blocked = set(limitations)
    return [m for m in moves if not (m.joints & blocked)]


def build_warmup(muscles: Collection[str], limitations: Collection[str] = ()) -> list[Move]:
    """Calentamiento de una sesión que entrena `muscles` (músculos principales de sus ejercicios)."""
    trained = set(muscles)
    areas = []
    if trained - LOWER - CORE:
        areas.append("upper")
    if trained & LOWER:
        areas.append("lower")
    if trained & CORE or not areas:
        areas.append("core")
    pools = [_allowed(_ACTIVATION[a], limitations) for a in areas]
    picked: list[Move] = []
    # uno de cada zona por turnos, para que ninguna se quede sin activar
    while len(picked) < MAX_ACTIVATIONS and any(pools):
        for pool in pools:
            if pool and len(picked) < MAX_ACTIVATIONS:
                picked.append(pool.pop(0))
    cardio = _allowed(_CARDIO, limitations)
    start = (
        Move(cardio[0].name, f"{WARMUP_MINUTES - 3} minutos suaves para subir pulsaciones")
        if cardio else _BREATHING
    )
    ramp = Move("Series de aproximación", "1-2 series ligeras del primer ejercicio antes de las series de trabajo")
    return [start, *picked, ramp]


def build_cardio(
    *,
    goal: str,
    session_minutes: int | None,
    strength_minutes: int,
    level: str | None = None,
    age: int | None = None,
    limitations: Collection[str] = (),
    medical_warning: bool = False,
) -> Cardio | None:
    """Cardio que cabe después de la fuerza (`strength_minutes` ya incluye el calentamiento), o None."""
    if medical_warning or not session_minutes:
        return None
    spare = session_minutes - strength_minutes
    minutes = min(MAX_CARDIO_MINUTES.get(goal, 20), spare // CARDIO_STEP_MINUTES * CARDIO_STEP_MINUTES)
    options = tuple(m.name for m in _allowed(_CARDIO, limitations))
    if minutes < CARDIO_STEP_MINUTES or not options:
        return None
    gentle = goal == "reconditioning" or level == "beginner" or (age is not None and age >= 50)
    how = (
        "Ritmo cómodo: puedes mantener una conversación." if gentle
        else "Ritmo moderado y constante: puedes hablar con frases cortas."
    )
    return Cardio(minutes, "suave" if gentle else "moderada", how, options)
