"""Descanso entre series: determinista y explicable.

Referencias: ACSM (2009) y Schoenfeld et al. (2016): 2-3 min en los básicos para hipertrofia, 3-5 min para fuerza, 1-2 min
en aislamientos y 30-90 s cuando el objetivo es metabólico (pérdida de grasa, reacondicionamiento). Dos cosas deciden el
descanso, y la tabla anterior solo miraba la primera:

1. el objetivo y el papel del ejercicio (principal, complementario, aislamiento);
2. lo que exige el propio ejercicio: un peso muerto agota más que un curl aunque ambos estén en el mismo papel
   (`rest_seconds` del catálogo), y las series pesadas (≤ 5 repeticiones) necesitan más recuperación que las de 12-15.
"""

from __future__ import annotations

STEP_SECONDS = 15
MIN_REST = 45
MAX_REST = 240
HEAVY_REPS = 5  # a partir de aquí (≤) la serie es pesada
LIGHT_REPS = 12  # a partir de aquí (≥) la serie es ligera

# Descanso de partida por objetivo y papel (s) basado en NSCA/ACSM y Singer et al. (2024).
BASE_REST = {
    "strength": {"main": 210, "secondary": 180, "isolation": 105},
    "hypertrophy": {"main": 150, "secondary": 120, "isolation": 90},
    "fat_loss": {"main": 90, "secondary": 75, "isolation": 60},
    "reconditioning": {"main": 90, "secondary": 75, "isolation": 60},
    "maintenance": {"main": 150, "secondary": 120, "isolation": 90},
}
# Límite superior por objetivo: en los metabólicos el descanso corto es parte del estímulo.
CAP_BY_GOAL = {"fat_loss": 90, "reconditioning": 90}
# Aislamientos: nunca más de esto (descansar de más no aporta y alarga la sesión).
ISOLATION_CAP = 90


def _round_step(seconds: float) -> int:
    return int(round(seconds / STEP_SECONDS) * STEP_SECONDS)


def recommended_rest(*, goal: str, kind: str, reps_min: int, exercise_rest: int | None = None) -> int:
    """Descanso (s) entre series de trabajo.

    `kind` es main | secondary | isolation. `exercise_rest` es el descanso propio del ejercicio en el catálogo: se
    promedia con el de partida para que el peso muerto pida más que el curl aunque compartan papel.
    """
    base = BASE_REST[goal][kind]
    rest = base if exercise_rest is None else (base + exercise_rest) / 2
    if reps_min <= HEAVY_REPS and kind != "isolation":
        rest += 30  # series pesadas: más recuperación neuromuscular
    elif reps_min >= LIGHT_REPS:
        rest -= 15  # series ligeras: menos fatiga por serie
    cap = CAP_BY_GOAL.get(goal, ISOLATION_CAP if kind == "isolation" else MAX_REST)
    return max(MIN_REST, min(cap, _round_step(rest)))
