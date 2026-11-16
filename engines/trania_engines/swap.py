"""Smart Swap: alternativas a un ejercicio según patrón de movimiento y material operativo.

Función pura y explicable, sin I/O: recibe el ejercicio actual, el catálogo candidato y los tipos de material
que el gimnasio tiene OPERATIVO ahora mismo; devuelve alternativas ordenadas, cada una con sus motivos.
No decide nada por la persona: solo ordena opciones que ella puede aceptar o no.
"""

from __future__ import annotations

from collections.abc import Collection, Iterable
from dataclasses import dataclass, field

from trania_engines.catalog import MUSCLES, ExerciseSpec

VERSION = "swap-1.0"
FREE_WEIGHT = frozenset({"barbell", "dumbbell", "bodyweight"})
# Material de apoyo: no define el tipo de ejercicio (un banco o un rack no "sustituyen" a una máquina).
SUPPORT = frozenset({"bench", "rack"})


@dataclass(frozen=True)
class SwapOption:
    exercise_id: str
    name: str
    score: int
    same_pattern: bool
    same_primary: bool
    free_weight: bool
    equipment: tuple[str, ...]
    reasons: tuple[str, ...] = field(default_factory=tuple)


@dataclass(frozen=True)
class SwapResult:
    current_available: bool  # ¿el material del ejercicio actual está operativo?
    missing_equipment: tuple[str, ...]  # material del actual que NO está operativo
    options: tuple[SwapOption, ...]
    version: str = VERSION


def missing_equipment(ex: ExerciseSpec, available: Collection[str]) -> tuple[str, ...]:
    """Material que el ejercicio necesita y no está operativo ('bodyweight' nunca falta)."""
    have = set(available) | {"bodyweight"}
    return tuple(e for e in ex.equipment if e not in have)


def _main_equipment(ex: ExerciseSpec) -> set[str]:
    return set(ex.equipment) - SUPPORT or set(ex.equipment)


def rank_swap_options(
    current: ExerciseSpec,
    candidates: Iterable[ExerciseSpec],
    available_equipment: Collection[str],
    *,
    limitations: Collection[str] = (),
    max_difficulty: int = 3,
    exclude_ids: Collection[str] = (),
    limit: int = 8,
) -> SwapResult:
    missing = missing_equipment(current, available_equipment)
    current_ok = not missing
    limits = set(limitations)
    excluded = set(exclude_ids) | {current.id}
    cur_main = _main_equipment(current)
    options: list[SwapOption] = []

    for c in candidates:
        if c.id in excluded:
            continue
        same_pattern = c.pattern == current.pattern
        same_primary = c.primary == current.primary
        if not (same_pattern or same_primary):
            continue  # ni patrón ni músculo: no es una sustitución razonable
        if missing_equipment(c, available_equipment):
            continue  # su material no está operativo
        if limits & set(c.joint_stress):
            continue  # carga una articulación limitada
        if c.difficulty > max_difficulty:
            continue

        score, reasons = 0, []
        if same_pattern and same_primary:
            score += 100
            reasons.append(f"Mismo patrón de movimiento y mismo músculo principal ({MUSCLES.get(c.primary, c.primary)}).")
        elif same_pattern:
            score += 70
            reasons.append("Mismo patrón de movimiento, con otro músculo principal.")
        else:
            score += 40
            reasons.append(f"Trabaja el mismo músculo principal ({MUSCLES.get(c.primary, c.primary)}) con otro patrón.")

        c_main = _main_equipment(c)
        free = bool(c_main) and c_main <= FREE_WEIGHT
        if c_main == cur_main:
            score += 20
            reasons.append("Usa el mismo tipo de material.")
        elif c_main & cur_main:
            score += 10
        if not current_ok:
            if free:
                score += 15
                reasons.append("Peso libre: no depende de la máquina fuera de servicio.")
            else:
                score += 5
                reasons.append("Máquina operativa del mismo patrón.")
        if c.type == current.type:
            score += 5
        score -= abs(c.difficulty - current.difficulty)

        options.append(SwapOption(
            exercise_id=c.id, name=c.name, score=score, same_pattern=same_pattern, same_primary=same_primary,
            free_weight=free, equipment=tuple(c.equipment), reasons=tuple(reasons),
        ))

    options.sort(key=lambda o: (-o.score, o.name))
    return SwapResult(current_available=current_ok, missing_equipment=missing, options=tuple(options[:limit]))
