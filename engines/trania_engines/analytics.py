"""Analítica corporal, recuperación y adaptación (Fase 5).

Principios:
- Determinista, explicable y sin I/O. Cada resultado trae sus motivos.
- Son INDICADORES ORIENTATIVOS: no diagnostican ni sustituyen a un profesional sanitario.
  Ninguna función decide cargas ni cambia un plan: devuelve sugerencias que una persona acepta o no.
- Ante datos insuficientes se dice "insufficient_data" en vez de inventar una conclusión.
"""

from __future__ import annotations

import math
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date
from statistics import mean

from trania_engines.catalog import MUSCLES

VERSION = "analytics-1.1"  # 1.1: la variabilidad de la frecuencia cardíaca (HRV) entra en la recuperación
PAIN_NOTE = (
    "Si lo que sientes es dolor (no agujetas) o dura varios días, no fuerces la zona "
    "y consulta a un profesional sanitario."
)


# ---------------------------------------------------------------- antropometría
def bmi(height_cm: float | None, weight_kg: float | None) -> float | None:
    """Índice de masa corporal. Indicador poblacional: no distingue masa muscular de grasa."""
    if not height_cm or not weight_kg or height_cm <= 0 or weight_kg <= 0:
        return None
    return round(weight_kg / (height_cm / 100) ** 2, 1)


def waist_hip_ratio(waist_cm: float | None, hip_cm: float | None) -> float | None:
    if not waist_cm or not hip_cm or waist_cm <= 0 or hip_cm <= 0:
        return None
    return round(waist_cm / hip_cm, 2)


def waist_height_ratio(waist_cm: float | None, height_cm: float | None) -> float | None:
    if not waist_cm or not height_cm or waist_cm <= 0 or height_cm <= 0:
        return None
    return round(waist_cm / height_cm, 2)


def navy_body_fat(
    sex: str | None,
    height_cm: float | None,
    waist_cm: float | None,
    neck_cm: float | None,
    hip_cm: float | None = None,
) -> float | None:
    """Estimación de % graso con la fórmula de la Marina de EE. UU. (error típico de varios puntos
    porcentuales). Devuelve None si faltan datos o las medidas no son coherentes."""
    if sex not in ("male", "female") or not height_cm or not waist_cm or not neck_cm:
        return None
    try:
        if sex == "male":
            diff = waist_cm - neck_cm
            if diff <= 0:
                return None
            pct = (
                495
                / (
                    1.0324
                    - 0.19077 * math.log10(diff)
                    + 0.15456 * math.log10(height_cm)
                )
                - 450
            )
        else:
            if not hip_cm:
                return None
            diff = waist_cm + hip_cm - neck_cm
            if diff <= 0:
                return None
            pct = (
                495
                / (
                    1.29579
                    - 0.35004 * math.log10(diff)
                    + 0.22100 * math.log10(height_cm)
                )
                - 450
            )
    except (ValueError, ZeroDivisionError):
        return None
    return round(pct, 1) if 2 <= pct <= 60 else None


@dataclass(frozen=True)
class Trend:
    slope_per_week: float
    points: int
    span_days: int
    confidence: str  # low | medium | high


def trend_per_week(
    points: list[tuple[date, float]], min_points: int = 3, min_span_days: int = 14
) -> Trend | None:
    """Pendiente por semana (mínimos cuadrados). Necesita al menos `min_points` medidas repartidas en
    `min_span_days` para no confundir el ruido diario con una tendencia."""
    pts = sorted(points)
    if len(pts) < min_points:
        return None
    span = (pts[-1][0] - pts[0][0]).days
    if span < min_span_days:
        return None
    xs = [(d - pts[0][0]).days for d, _ in pts]
    ys = [v for _, v in pts]
    mx, my = mean(xs), mean(ys)
    den = sum((x - mx) ** 2 for x in xs)
    if den == 0:
        return None
    slope_day = sum((x - mx) * (y - my) for x, y in zip(xs, ys, strict=True)) / den
    conf = (
        "high"
        if len(pts) >= 8 and span >= 42
        else "medium"
        if len(pts) >= 5 and span >= 28
        else "low"
    )
    return Trend(round(slope_day * 7, 3), len(pts), span, conf)


def weight_goal_feedback(
    goal: str | None, trend: Trend | None, current_kg: float | None
) -> str:
    """Compara la tendencia del peso con el objetivo declarado. Solo orienta; no prescribe dietas."""
    if trend is None or not current_kg:
        return "Registra tu peso al menos 3 veces en 2 semanas para ver tu tendencia."
    pct = trend.slope_per_week / current_kg * 100  # % del peso corporal por semana
    if goal == "fat_loss":
        if pct > 0.1:
            return "Tu peso sube, y tu objetivo es perder grasa. Revisa constancia y hábitos con tu entrenador."
        if pct >= -0.25:
            return "Tu peso apenas cambia. Para perder grasa suele verse una bajada gradual."
        if pct >= -1.0:
            return "Vas a un ritmo de pérdida gradual y sostenible."
        return (
            "Pierdes peso muy rápido (más de un 1 % semanal). Un ritmo más suave suele proteger el músculo; "
            "comenta tu caso con un profesional."
        )
    if goal == "hypertrophy":
        if pct < -0.1:
            return "Tu peso baja y tu objetivo es ganar masa muscular. Tal vez comes menos de lo que necesitas."
        if pct <= 0.5:
            return "Tu peso sube de forma gradual, compatible con ganar masa."
        return (
            "Subes de peso muy rápido (más de un 0,5 % semanal): parte puede ser grasa."
        )
    if abs(pct) <= 0.25:
        return "Tu peso se mantiene estable."
    return f"Tu peso {'sube' if pct > 0 else 'baja'} sobre un {abs(pct):.1f} % semanal."


# ---------------------------------------------------------------- recuperación
@dataclass(frozen=True)
class CheckIn:
    sleep_hours: float
    sleep_quality: int  # 1 (mala) – 5 (excelente)
    soreness: int  # 1 (nada) – 5 (mucha)
    stress: int  # 1 (bajo) – 5 (alto)
    energy: int  # 1 (baja) – 5 (alta)
    resting_hr: int | None = None
    hrv_ms: float | None = None  # HRV (SDNN/RMSSD) importada de un reloj o banda; opcional


@dataclass(frozen=True)
class Readiness:
    score: int
    band: str  # good | moderate | low
    factors: list[str] = field(default_factory=list)
    advice: str = ""
    version: str = VERSION


def _sleep_hours_score(h: float) -> float:
    if h >= 7:
        return 100.0 if h <= 9 else 80.0
    if h <= 4:
        return 0.0
    return (h - 4) / 3 * 100


def _scale(v: int, inverted: bool = False) -> float:
    v = min(5, max(1, v))
    return ((5 - v) if inverted else (v - 1)) / 4 * 100


def readiness(c: CheckIn, baseline_hr: float | None = None, baseline_hrv: float | None = None) -> Readiness:
    """Puntuación 0–100 de predisposición al entrenamiento a partir de un cuestionario diario."""
    parts = {
        "sleep": (0.30, _sleep_hours_score(c.sleep_hours)),
        "sleep_q": (0.15, _scale(c.sleep_quality)),
        "soreness": (0.20, _scale(c.soreness, inverted=True)),
        "stress": (0.15, _scale(c.stress, inverted=True)),
        "energy": (0.20, _scale(c.energy)),
    }
    score = sum(w * v for w, v in parts.values())
    factors: list[str] = []
    if c.sleep_hours < 6:
        factors.append(f"Has dormido poco ({c.sleep_hours:g} h)")
    if c.sleep_quality <= 2:
        factors.append("Sueño de baja calidad")
    if c.soreness >= 4:
        factors.append("Mucha fatiga muscular o agujetas")
    if c.stress >= 4:
        factors.append("Estrés alto")
    if c.energy <= 2:
        factors.append("Energía baja")
    if c.resting_hr and baseline_hr and c.resting_hr >= baseline_hr + 7:
        score -= 10
        factors.append(
            f"Pulso en reposo ({c.resting_hr} ppm) por encima de tu habitual (~{baseline_hr:.0f} ppm)"
        )
    if c.hrv_ms and baseline_hrv:
        # La HRV es muy personal (varía entre personas y entre dispositivos): solo cuenta frente a la propia base.
        ratio = c.hrv_ms / baseline_hrv
        if ratio <= HRV_LOW_RATIO:
            score -= 10
            factors.append(f"HRV ({c.hrv_ms:.0f} ms) muy por debajo de tu habitual (~{baseline_hrv:.0f} ms)")
        elif ratio <= HRV_DIP_RATIO:
            score -= 5
            factors.append(f"HRV ({c.hrv_ms:.0f} ms) algo por debajo de tu habitual (~{baseline_hrv:.0f} ms)")
    score_i = round(min(100, max(0, score)))
    band = "good" if score_i >= 70 else "moderate" if score_i >= 45 else "low"
    advice = {
        "good": "Te encuentras en buenas condiciones: puedes seguir tu plan con normalidad.",
        "moderate": "Recuperación intermedia: mantén las cargas previstas y no busques marcas hoy; vigila las sensaciones.",
        "low": (
            "Recuperación baja: hoy es mejor una sesión más ligera (menos series, sin llegar al fallo) o "
            "descanso activo. " + PAIN_NOTE
        ),
    }[band]
    if c.soreness >= 5:
        advice += " " + PAIN_NOTE
    return Readiness(score_i, band, factors, advice)


def baseline_resting_hr(values: list[int]) -> float | None:
    vals = [v for v in values if v]
    return mean(vals) if len(vals) >= 5 else None


HRV_LOW_RATIO = 0.80  # ≤80 % de tu base: señal clara de fatiga acumulada o estrés
HRV_DIP_RATIO = 0.90  # ≤90 %: leve descenso
HRV_MIN_DAYS = 5  # con menos días la base no es fiable


def baseline_hrv(values: list[float]) -> float | None:
    """Base personal de HRV: la mediana (robusta a un día raro) de los últimos días con dato."""
    vals = sorted(v for v in values if v and v > 0)
    if len(vals) < HRV_MIN_DAYS:
        return None
    mid = len(vals) // 2
    return vals[mid] if len(vals) % 2 else (vals[mid - 1] + vals[mid]) / 2


# ---------------------------------------------------------------- adaptación
@dataclass(frozen=True)
class WeekLoad:
    week_start: date
    sessions: int
    volume_kg: float  # suma reps × peso de las series de trabajo
    avg_feeling: float | None = None  # 1–5


@dataclass(frozen=True)
class Adaptation:
    status: str  # insufficient_data | adapting | plateau | accumulating_fatigue | deload_due
    reasons: list[str]
    suggestions: list[str]
    confidence: str
    version: str = VERSION


MIN_WEEKS = 3
DELOAD_AFTER_WEEKS = 6
VOLUME_JUMP = 1.30


def _is_deload(week: WeekLoad, prior: list[WeekLoad]) -> bool:
    base = [w.volume_kg for w in prior if w.volume_kg > 0]
    return bool(base) and week.volume_kg <= 0.7 * mean(base)


def adaptation(
    weeks: list[WeekLoad], e1rm_change_pct: float | None, avg_readiness: float | None
) -> Adaptation:
    """Valora cómo está respondiendo la persona al entrenamiento.

    `weeks`: semanas consecutivas (más antigua primero, las semanas sin entrenar con sessions=0).
    `e1rm_change_pct`: variación media (%) del 1RM estimado de los ejercicios principales en la ventana.
    """
    active = [w for w in weeks if w.sessions > 0]
    if len(weeks) < MIN_WEEKS or len(active) < MIN_WEEKS:
        return Adaptation(
            "insufficient_data",
            ["Aún hay pocas semanas de entrenamiento registradas."],
            [
                f"Entrena y registra al menos {MIN_WEEKS} semanas para valorar tu adaptación."
            ],
            "low",
        )
    reasons: list[str] = []
    suggestions: list[str] = []
    conf = "high" if len(active) >= 6 and e1rm_change_pct is not None else "medium"

    recent = weeks[-2:]
    feelings = [w.avg_feeling for w in recent if w.avg_feeling is not None]
    low_feeling = bool(feelings) and mean(feelings) <= 2.5
    low_ready = avg_readiness is not None and avg_readiness < 50
    dropping = e1rm_change_pct is not None and e1rm_change_pct <= -2.0
    if low_feeling:
        reasons.append("Tu sensación media en las últimas 2 semanas es baja")
    if low_ready:
        reasons.append(f"Tu recuperación media es baja ({avg_readiness:.0f}/100)")
    if dropping:
        reasons.append(f"Tu fuerza estimada ha bajado un {abs(e1rm_change_pct):.1f} %")
    if len(weeks) >= 4:
        prev = [w.volume_kg for w in weeks[-4:-1] if w.volume_kg > 0]
        if prev and weeks[-1].volume_kg > VOLUME_JUMP * mean(prev):
            reasons.append(
                "El volumen de la última semana subió más de un 30 % respecto a las anteriores"
            )
            suggestions.append(
                "Evita subidas bruscas de volumen: sube de forma gradual."
            )

    if dropping and (low_feeling or low_ready) or (low_feeling and low_ready):
        suggestions[:0] = [
            "Planifica una semana de descarga (≈ 60 % del volumen) antes de seguir progresando.",
            "Prioriza el sueño y la alimentación esta semana.",
        ]
        return Adaptation("accumulating_fatigue", reasons, suggestions, conf)

    streak = 0
    for i in range(len(weeks) - 1, -1, -1):
        if weeks[i].sessions == 0 or _is_deload(weeks[i], weeks[max(0, i - 4) : i]):
            break
        streak += 1
    if streak >= DELOAD_AFTER_WEEKS:
        reasons.append(
            f"Llevas {streak} semanas seguidas sin una semana de menor carga"
        )
        suggestions.append(
            "Una semana de descarga programada suele ayudar a asimilar lo entrenado."
        )
        return Adaptation("deload_due", reasons, suggestions, conf)

    if e1rm_change_pct is None:
        return Adaptation(
            "insufficient_data",
            reasons + ["No hay suficientes marcas comparables todavía."],
            ["Registra tus series con peso y repeticiones para medir tu progreso."],
            "low",
        )
    if e1rm_change_pct >= 1.0:
        return Adaptation(
            "adapting",
            reasons + [f"Tu fuerza estimada ha subido un {e1rm_change_pct:.1f} %"],
            suggestions + ["Buena respuesta: mantén el plan actual."],
            conf,
        )
    reasons.append("Tu fuerza estimada apenas ha cambiado en este periodo")
    suggestions.append(
        "Revisa con tu entrenador el rango de repeticiones, el descanso o la variedad de ejercicios."
    )
    return Adaptation("plateau", reasons, suggestions, conf)


# ---------------------------------------------------------------- volumen efectivo semanal
# Una serie es «efectiva» si no es de calentamiento y se hizo cerca del fallo (RIR <= 4); sin RIR anotado se
# da por efectiva (no se penaliza a quien no lo registra). El músculo principal recibe 1 serie y cada
# secundario 0,5, la misma convención que usa el generador de rutinas (`routine._credit`).
EFFECTIVE_MAX_RIR = 4
SECONDARY_CREDIT = 0.5


@dataclass(frozen=True)
class PerformedSet:
    primary: str
    secondary: tuple[str, ...]
    reps: int
    rir: int | None = None
    is_warmup: bool = False


@dataclass(frozen=True)
class MuscleVolume:
    muscle: str
    effective_sets: float
    planned_sets: float
    ratio: float | None  # efectivo / planificado; None si no hay plan
    band: str  # none | unplanned | low | below | on_target | above


def is_effective_set(s: PerformedSet) -> bool:
    return not s.is_warmup and s.reps >= 1 and (s.rir is None or s.rir <= EFFECTIVE_MAX_RIR)


def effective_weekly_volume(sets: Iterable[PerformedSet]) -> dict[str, float]:
    """Series efectivas por grupo muscular a partir de las series realmente ejecutadas."""
    out: dict[str, float] = {}
    for s in sets:
        if not is_effective_set(s):
            continue
        out[s.primary] = out.get(s.primary, 0.0) + 1.0
        for m in s.secondary:
            out[m] = out.get(m, 0.0) + SECONDARY_CREDIT
    return {m: round(v, 1) for m, v in out.items()}


def planned_for_week(weekly_sets: dict[str, float], volume_factor: float = 1.0) -> dict[str, float]:
    """Series planificadas por músculo en una semana del mesociclo (factor 1.0 = semana base)."""
    return {m: round(float(v) * volume_factor, 1) for m, v in weekly_sets.items()}


def _band(effective: float, planned: float) -> tuple[float | None, str]:
    if planned <= 0:
        return None, ("unplanned" if effective > 0 else "none")
    ratio = round(effective / planned, 2)
    if ratio < 0.5:
        return ratio, "low"
    if ratio < 0.85:
        return ratio, "below"
    if ratio <= 1.25:
        return ratio, "on_target"
    return ratio, "above"


def volume_vs_plan(effective: dict[str, float], planned: dict[str, float]) -> list[MuscleVolume]:
    """Mapa de calor: cada músculo con su volumen efectivo, el planificado y el nivel de cumplimiento."""
    muscles = [m for m in MUSCLES] + sorted((set(effective) | set(planned)) - set(MUSCLES))
    out = []
    for m in muscles:
        e, p = float(effective.get(m, 0.0)), float(planned.get(m, 0.0))
        ratio, band = _band(e, p)
        out.append(MuscleVolume(m, e, p, ratio, band))
    return out
