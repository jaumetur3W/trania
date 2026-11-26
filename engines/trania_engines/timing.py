"""Duración estimada de una sesión: una sola fórmula para generar, autorregular, periodizar y mostrar.

Es el tiempo que el usuario dedica desde que empieza hasta que termina, así que cuenta:
  · calentamiento (WARMUP_MINUTES),
  · el trabajo de cada serie (SECONDS_PER_REP × repeticiones, tomando el punto medio del rango),
  · el descanso tras cada serie,
y se redondea al múltiplo de 5 minutos más cercano (78 min → 80, 77 min → 75).
"""
import math
from collections.abc import Iterable

SECONDS_PER_REP = 4.0
WARMUP_MINUTES = 5
ROUND_TO_MINUTES = 5
MIN_SESSION_MINUTES = 10

# (series, repeticiones mín., repeticiones máx., descanso en segundos)
SetSpec = tuple[int, int, int, int]


def raw_minutes(items: Iterable[SetSpec]) -> float:
    """Minutos sin redondear: calentamiento + Σ series × (repeticiones × 4 s + descanso)."""
    seconds = sum(sets * ((reps_min + reps_max) / 2 * SECONDS_PER_REP + rest)
                  for sets, reps_min, reps_max, rest in items)
    return WARMUP_MINUTES + seconds / 60


def round_minutes(minutes: float) -> int:
    """Al múltiplo de 5 más cercano (la mitad sube), con un mínimo razonable."""
    return max(MIN_SESSION_MINUTES, math.floor(minutes / ROUND_TO_MINUTES + 0.5) * ROUND_TO_MINUTES)


def estimate_minutes(items: Iterable[SetSpec]) -> int:
    """Duración mostrada al usuario, en minutos y múltiplo de 5."""
    return round_minutes(raw_minutes(items))
