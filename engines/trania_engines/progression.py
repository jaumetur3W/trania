"""Motor de progresión: analiza el historial de un ejercicio y recomienda qué hacer.

Principios (Fase 4):
- Doble progresión: primero se sube el rango de repeticiones; al alcanzar el tope en todas las series,
  de forma sostenida y sin señales de fatiga, se recomienda subir carga.
- Prudente: NUNCA recomienda subir carga si no se cumplen los objetivos previstos o hay señales de fatiga.
- Solo RECOMIENDA. Nada se aplica sin que lo confirme la persona o su entrenador.
- Explicable: cada recomendación lleva sus motivos y un nivel de confianza según los datos disponibles.
- Determinista y sin dependencias; no es un diagnóstico ni consejo médico.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import date, timedelta
from statistics import mean

VERSION = "progression-1.0"
RELIABLE_REPS_FOR_1RM = 12
MIN_COMPLETION = 0.7  # fracción mínima de series previstas para sacar conclusiones
INCREASE_PCT_UPPER, INCREASE_PCT_LOWER = 0.025, 0.05
DELOAD_PCT = 0.10
DECREASE_PCT = 0.05
E1RM_DROP = 0.05  # caída relevante del 1RM estimado
STAGNATION_MIN = 0.01  # mejora mínima del 1RM estimado en la ventana


@dataclass(frozen=True)
class SetRecord:
    reps: int
    weight_kg: float
    rir: int | None = None
    rpe: float | None = None
    is_warmup: bool = False


@dataclass(frozen=True)
class SessionPerformance:
    on: date
    sets: tuple[SetRecord, ...]
    feeling: int | None = (
        None  # 1 (muy mal) .. 5 (muy bien), sensación global de la sesión
    )


@dataclass(frozen=True)
class Prescription:
    sets: int
    reps_min: int
    reps_max: int
    rir_target: int


@dataclass(frozen=True)
class ExerciseContext:
    load_step_kg: float = (
        2.5  # salto mínimo de carga disponible (disco, pin de máquina…)
    )
    bodyweight: bool = False  # sin carga externa: se progresa en repeticiones
    lower_body: bool = False


@dataclass
class Recommendation:
    kind: str
    message: str
    reasons: list[str] = field(default_factory=list)
    confidence: str = "low"  # low | medium | high
    from_kg: float | None = None
    to_kg: float | None = None
    target_reps: tuple[int, int] | None = None
    set_delta: int = 0  # cambio de series sugerido (p. ej. -1)
    version: str = VERSION


# ------------------------------------------------------------------ utilidades
def epley_1rm(weight_kg: float, reps: int) -> float | None:
    """1RM estimado (Epley). Solo fiable hasta ~12 repeticiones; por encima devuelve None."""
    if reps < 1 or weight_kg <= 0 or reps > RELIABLE_REPS_FOR_1RM:
        return None
    return round(weight_kg if reps == 1 else weight_kg * (1 + reps / 30), 2)


def set_records(weight_kg: float, reps: int) -> dict[str, float]:
    """Marcas que una serie podría batir: peso máximo, 1RM estimado y, sin carga, repeticiones máximas."""
    out: dict[str, float] = {}
    if reps < 1:
        return out
    if weight_kg > 0:
        out["max_weight"] = float(weight_kg)
        e = epley_1rm(weight_kg, reps)
        if e is not None:
            out["est_1rm"] = e
    else:
        out["max_reps"] = float(reps)
    return out


def _working(sets) -> list[SetRecord]:
    return [s for s in sets if not s.is_warmup and s.reps > 0]


def _rir(s: SetRecord) -> float | None:
    if s.rir is not None:
        return float(s.rir)
    if s.rpe is not None:
        return max(0.0, 10.0 - s.rpe)
    return None


def _top_load(ws: list[SetRecord]) -> float:
    return max((s.weight_kg for s in ws), default=0.0)


def _session_e1rm(sess: SessionPerformance) -> float | None:
    vals = [
        e
        for s in _working(sess.sets)
        if (e := epley_1rm(s.weight_kg, s.reps)) is not None
    ]
    return max(vals) if vals else None


def _avg_rir(sess: SessionPerformance) -> float | None:
    vals = [r for s in _working(sess.sets) if (r := _rir(s)) is not None]
    return mean(vals) if vals else None


def _round_to_step(x: float, step: float) -> float:
    return round(round(x / step) * step, 2)


def _confidence(n_sessions: int) -> str:
    return "high" if n_sessions >= 3 else "medium" if n_sessions == 2 else "low"


def _hit_top(sess: SessionPerformance, p: Prescription) -> bool:
    ws = _working(sess.sets)
    return len(ws) >= max(1, math.ceil(MIN_COMPLETION * p.sets)) and all(
        s.reps >= p.reps_max for s in ws
    )


def _missed_half(sess: SessionPerformance, p: Prescription) -> bool:
    ws = _working(sess.sets)
    return bool(ws) and sum(s.reps < p.reps_min for s in ws) * 2 >= len(ws)


def fatigue_signals(history: list[SessionPerformance], p: Prescription) -> list[str]:
    """Señales de fatiga/sobrecarga en las últimas sesiones (declaradas y de rendimiento)."""
    sig: list[str] = []
    last2 = history[-2:]
    if len(last2) == 2 and all(h.feeling is not None and h.feeling <= 2 for h in last2):
        sig.append("sensación general baja en las dos últimas sesiones")
    elif history and history[-1].feeling is not None and history[-1].feeling <= 1:
        sig.append("sensación general muy baja en la última sesión")
    rirs = [_avg_rir(h) for h in last2]
    if len(last2) == 2 and all(r is not None and r <= p.rir_target - 2 for r in rirs):
        sig.append(
            "esfuerzo muy superior al previsto (RIR real ≥ 2 por debajo del objetivo) en dos sesiones"
        )
    e = [_session_e1rm(h) for h in history]
    if len(history) >= 4 and all(v is not None for v in e[-4:]):
        best_before = max(e[-4:-2])
        if all(v < best_before * (1 - E1RM_DROP) for v in e[-2:]):  # type: ignore[operator]
            sig.append(
                "caída del rendimiento (1RM estimado −5 %) en dos sesiones seguidas"
            )
    return sig


# ------------------------------------------------------------------ evaluación por ejercicio
def evaluate_set(
    s: SetRecord, p: Prescription, ctx: ExerciseContext | None = None
) -> Recommendation | None:
    """Pista inmediata tras registrar UNA serie: si llega al tope del rango de repeticiones con margen de esfuerzo,
    sugiere subir la carga para la siguiente serie y volver al principio del rango.

    No sugiere nada con calentamientos, ejercicios sin carga externa, ni cuando la serie fue mucho más dura de lo
    previsto (RIR más de 1 por debajo del objetivo): ahí se consolida antes de subir. Es solo una sugerencia; la
    evaluación al terminar la sesión (`evaluate_exercise`) no cambia."""
    ctx = ctx or ExerciseContext()
    if s.is_warmup or ctx.bodyweight or s.weight_kg <= 0 or s.reps < p.reps_max:
        return None
    rir = _rir(s)
    if rir is not None and rir < p.rir_target - 1:
        return None
    pct = INCREASE_PCT_LOWER if ctx.lower_body else INCREASE_PCT_UPPER
    to = max(
        _round_to_step(s.weight_kg * (1 + pct), ctx.load_step_kg),
        s.weight_kg + ctx.load_step_kg,
    )
    return Recommendation(
        "increase_load",
        f"Has llegado a {p.reps_max} repeticiones: prueba {to:g} kg en la siguiente serie "
        f"y vuelve a {p.reps_min}–{p.reps_max}.",
        [
            f"{s.reps} repeticiones con {s.weight_kg:g} kg (tope del rango: {p.reps_max})"
            + ("" if rir is None else f"; RIR {rir:g} (objetivo {p.rir_target})")
        ],
        "medium",
        s.weight_kg,
        to,
        target_reps=(p.reps_min, p.reps_max),
    )


def evaluate_exercise(
    history: list[SessionPerformance],
    p: Prescription,
    goal: str,
    ctx: ExerciseContext | None = None,
) -> Recommendation:
    """`history` en orden cronológico (la última sesión es la más reciente)."""
    ctx = ctx or ExerciseContext()
    if not history:
        return Recommendation(
            "insufficient_data",
            "Aún no hay registros de este ejercicio.",
            ["sin historial"],
        )
    last = history[-1]
    ws = _working(last.sets)
    conf = _confidence(len(history))
    load = _top_load(ws)
    need = max(1, math.ceil(MIN_COMPLETION * p.sets))
    if len(ws) < need:
        return Recommendation(
            "maintain",
            "Registra más series para poder valorar tu progreso.",
            [
                f"solo {len(ws)} serie(s) de trabajo registradas; se necesitan al menos {need}"
            ],
            "low",
            load or None,
            load or None,
        )

    fatigue = fatigue_signals(history, p)
    e1 = [_session_e1rm(h) for h in history]
    drop = any("caída del rendimiento" in s for s in fatigue)

    # 1) Fatiga o caída de rendimiento -> descarga prudente; nunca subir carga
    if (
        drop
        or len([s for s in fatigue if "sensación" in s])
        and any("esfuerzo" in s for s in fatigue)
    ):
        to = (
            _round_to_step(load * (1 - DELOAD_PCT), ctx.load_step_kg)
            if load and not ctx.bodyweight
            else None
        )
        return Recommendation(
            "deload",
            "Señales de fatiga acumulada: haz una semana de descarga y no subas carga.",
            fatigue
            + ["se reduce la carga ~10 % y una serie por ejercicio durante una semana"],
            conf,
            load or None,
            to,
            set_delta=-1,
        )
    if fatigue:
        return Recommendation(
            "decrease_volume",
            "Hay señales de cansancio: mantén la carga y quita una serie por ejercicio unos días.",
            fatigue,
            conf,
            load or None,
            load or None,
            set_delta=-1,
        )

    # 2) No se alcanzan las repeticiones mínimas
    if _missed_half(last, p):
        prev_missed = len(history) >= 2 and _missed_half(history[-2], p)
        if prev_missed and load and not ctx.bodyweight:
            to = max(0.0, _round_to_step(load * (1 - DECREASE_PCT), ctx.load_step_kg))
            return Recommendation(
                "decrease_load",
                "No llegas al mínimo de repeticiones desde hace dos sesiones: baja un poco la carga.",
                [
                    f"menos de {p.reps_min} repeticiones en la mitad o más de las series, dos sesiones seguidas"
                ],
                conf,
                load,
                to,
                target_reps=(p.reps_min, p.reps_max),
            )
        return Recommendation(
            "maintain",
            "No has llegado al mínimo de repeticiones: repite la misma carga.",
            [f"menos de {p.reps_min} repeticiones en la mitad o más de las series"],
            conf,
            load or None,
            load or None,
        )

    hit = _hit_top(last, p)
    avg_rir = _avg_rir(last)
    gap = (
        None if avg_rir is None else avg_rir - p.rir_target
    )  # negativo = más duro de lo previsto

    # 3) Tope de repeticiones sostenido y sin trabajar al límite -> subir carga
    if hit and not ctx.bodyweight and load:
        confirmed = len(history) >= 2 and _hit_top(history[-2], p)
        too_hard = gap is not None and gap < -1
        if too_hard:
            return Recommendation(
                "maintain",
                "Llegas al tope pero con más esfuerzo del previsto: consolida antes de subir.",
                [f"RIR medio {avg_rir:.1f} frente al objetivo {p.rir_target}"],
                conf,
                load,
                load,
            )
        if not confirmed:
            return Recommendation(
                "maintain",
                "Has alcanzado el tope de repeticiones: una sesión más igual y subimos la carga.",
                ["tope de repeticiones en todas las series (1.ª sesión)"],
                conf,
                load,
                load,
            )
        pct = INCREASE_PCT_LOWER if ctx.lower_body else INCREASE_PCT_UPPER
        to = max(
            _round_to_step(load * (1 + pct), ctx.load_step_kg), load + ctx.load_step_kg
        )
        return Recommendation(
            "increase_load",
            f"Sube la carga de {load:g} kg a {to:g} kg y vuelve al principio del rango.",
            [
                "tope de repeticiones en todas las series durante dos sesiones seguidas",
                "sin señales de fatiga"
                + (
                    ""
                    if gap is None
                    else f"; RIR medio {avg_rir:.1f} (objetivo {p.rir_target})"
                ),
            ],
            conf,
            load,
            to,
            target_reps=(p.reps_min, p.reps_max),
        )
    if hit and ctx.bodyweight:
        return Recommendation(
            "add_reps",
            "Has llegado al tope con tu peso corporal: añade lastre o una variante más difícil.",
            ["tope de repeticiones en todas las series sin carga externa"],
            conf,
            None,
            None,
        )

    # 4) Demasiado fácil de forma sostenida
    if len(history) >= 2 and not ctx.bodyweight and load:
        gaps = [
            (_avg_rir(h) or 0) - p.rir_target if _avg_rir(h) is not None else None
            for h in history[-2:]
        ]
        if all(g is not None and g >= 2 for g in gaps) and not _missed_half(last, p):
            to = max(
                _round_to_step(load * (1 + INCREASE_PCT_UPPER), ctx.load_step_kg),
                load + ctx.load_step_kg,
            )
            return Recommendation(
                "increase_load",
                f"Te sobra margen: prueba {to:g} kg.",
                [
                    "RIR real al menos 2 por encima del objetivo en dos sesiones seguidas",
                    "sin señales de fatiga",
                ],
                conf,
                load,
                to,
                target_reps=(p.reps_min, p.reps_max),
            )

    # 5) Estancamiento
    valid = [v for v in e1 if v is not None]
    if len(history) >= 4 and len(valid) >= 4:
        window = valid[-4:]
        if (max(window[1:]) - window[0]) / window[0] < STAGNATION_MIN:
            if (
                len(history) >= 6
                and (max(valid[-3:]) - valid[-6]) / valid[-6] < STAGNATION_MIN
            ):
                return Recommendation(
                    "substitute",
                    "Llevas varias semanas sin mejorar: cambia a un ejercicio alternativo equivalente.",
                    [
                        "1RM estimado sin mejora (< 1 %) en 6 sesiones",
                        "sin señales de fatiga",
                    ],
                    conf,
                    load or None,
                    None,
                )
            alt = (
                (6, 10)
                if goal in ("strength",)
                else (8, 12)
                if p.reps_min >= 10
                else (10, 15)
            )
            return Recommendation(
                "change_rep_range",
                f"Estancamiento: prueba otro rango de repeticiones ({alt[0]}–{alt[1]}) durante 3–4 semanas.",
                [
                    "1RM estimado sin mejora (< 1 %) en las últimas 4 sesiones",
                    "sin señales de fatiga",
                ],
                conf,
                load or None,
                load or None,
                target_reps=alt,
            )

    # 6) Dentro del rango: seguir sumando repeticiones
    ws_min = min(s.reps for s in ws)
    return Recommendation(
        "add_reps",
        f"Mantén {load:g} kg e intenta una repetición más por serie hasta llegar a {p.reps_max}."
        if load
        else f"Intenta una repetición más por serie hasta llegar a {p.reps_max}.",
        [
            f"repeticiones actuales {ws_min}–{max(s.reps for s in ws)} dentro del rango {p.reps_min}–{p.reps_max}"
        ],
        conf,
        load or None,
        load or None,
        target_reps=(min(ws_min + 1, p.reps_max), p.reps_max),
    )


# ------------------------------------------------------------------ adherencia / planificación
def evaluate_adherence(
    planned_per_week: int, completed_on: list[date], today: date, weeks: int = 2
) -> Recommendation | None:
    """Revisa la frecuencia: si la adherencia es baja se sugiere ajustar la planificación (no insistir en volumen)."""
    if planned_per_week < 1 or weeks < 1:
        return None
    since = today - timedelta(days=7 * weeks)
    done = sum(1 for d in completed_on if since < d <= today)
    expected = planned_per_week * weeks
    ratio = done / expected
    if ratio >= 0.75:
        return None
    suggested = max(1, round(planned_per_week * max(ratio, 0.25)))
    return Recommendation(
        "review_plan",
        f"Has completado {done} de {expected} sesiones previstas en {weeks} semanas: conviene replantear la frecuencia a {suggested} día(s) por semana.",
        [
            f"adherencia {ratio:.0%} (< 75 %)",
            "un plan que se pueda cumplir progresa más que uno ambicioso que se abandona",
        ],
        "high" if ratio < 0.5 else "medium",
        set_delta=0,
    )
