"""Algoritmo de autoregulación del entrenamiento diario (TranIA Intelligence).

Modula la sesión de entrenamiento del día en función del estado de recuperación
(readiness score 0-100, agujetas localizadas, estrés y horas de sueño).

Principios:
- Determinista, explicable y sin dependencias externas (puro Python).
- Prerrogativa del atleta: sugiere adaptaciones pedagógicas y razonadas, nunca impone.
- Seguridad articular y técnica: a menor recuperación, mayor margen respecto al fallo (RIR).
"""

from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass, field

from trania_engines.catalog import PlannedSession

VERSION = "autoregulation-1.0"


@dataclass(frozen=True)
class DailyWellnessInput:
    """Datos diarios de recuperación del atleta para la sesión."""
    readiness_score: int  # 0 a 100
    soreness: int = 1     # Escala 1 (nada) a 5 (severa)
    stress: int = 1       # Escala 1 (bajo) a 5 (muy alto)
    sleep_hours: float | None = None
    sore_muscles: tuple[str, ...] = ()  # Músculos específicos con molestias


@dataclass
class AutoregulatedSession:
    """Resultado del ajuste diario con justificación transparente."""
    version: str
    original_name: str
    session: PlannedSession
    readiness_band: str  # "optimal" | "moderate" | "low" | "critical"
    strategy: str        # "full_capacity" | "standard" | "reduced_volume" | "active_recovery"
    modifications: list[str] = field(default_factory=list)
    coach_advice: str = ""


def autoregulate_session(
    session: PlannedSession,
    wellness: DailyWellnessInput,
) -> AutoregulatedSession:
    """Ajusta una sesión programada según el estado diario de recuperación."""
    score = max(0, min(100, wellness.readiness_score))
    adj_session = deepcopy(session)
    modifications: list[str] = []

    # 1. Determinar banda de readiness
    if score >= 75:
        band = "optimal"
        strategy = "full_capacity"
    elif score >= 50:
        band = "moderate"
        strategy = "standard"
    elif score >= 30:
        band = "low"
        strategy = "reduced_volume"
    else:
        band = "critical"
        strategy = "active_recovery"

    sore_set = set(wellness.sore_muscles)

    # 2. Aplicar reglas según estrategia
    if strategy == "full_capacity":
        if score >= 85 and (wellness.sleep_hours is None or wellness.sleep_hours >= 7.5):
            coach_advice = (
                "Excelente estado de recuperación (puntuación "
                f"{score}/100). Día óptimo para buscar el rango alto de repeticiones o intentar "
                "sobrecarga progresiva en los ejercicios principales."
            )
        else:
            coach_advice = (
                f"Buena recuperación ({score}/100). Mantén las cargas y series prescritas en tu plan."
            )

    elif strategy == "standard":
        coach_advice = (
            f"Recuperación intermedia ({score}/100). Ejecuta la sesión programada prestando atención "
            "a la técnica. Si notas fatiga prematura, evita llegar al fallo muscular."
        )
        # Si hay agujetas notables (>= 3) en músculos de la sesión, modular accesorios
        if wellness.soreness >= 3 and sore_set:
            for ex in adj_session.exercises:
                if ex.role == "accessory" and ex.sets > 2:
                    ex.sets -= 1
                    modifications.append(
                        f"Se reduce 1 serie en el accesorio ({ex.exercise_id}) por agujetas previas declaradas."
                    )

    elif strategy == "reduced_volume":
        coach_advice = (
            f"Recuperación baja ({score}/100, sueño/estrés comprometido). Se modula la sesión para "
            "estimular sin sobrecargar el sistema nervioso central ni acumular fatiga residual."
        )
        for ex in adj_session.exercises:
            # Aumentar margen de seguridad (RIR +1)
            ex.rir = min(4, ex.rir + 1)
            # Aumentar descansos en compuestos para técnica limpia
            if ex.role in ("main", "secondary"):
                ex.rest_seconds += 20
            # Reducir volumen en accesorios
            if ex.role == "accessory" and ex.sets > 1:
                ex.sets = max(1, ex.sets - 1)
                modifications.append(
                    f"Accesorio {ex.exercise_id}: se reduce 1 serie para recortar volumen basura."
                )

        modifications.append("Se aumenta en +1 el RIR objetivo (más lejos del fallo) para proteger la técnica.")
        modifications.append("Se añaden 20 s de descanso adicional en ejercicios principales.")

    else:  # active_recovery
        coach_advice = (
            f"Recuperación crítica ({score}/100). Tu cuerpo necesita descanso o regeneración activa. "
            "Se transforman los ejercicios a series de movilidad y flujo sanguíneo sin carga límite."
        )
        for ex in adj_session.exercises:
            ex.sets = min(2, ex.sets)
            ex.rir = 4
            ex.reps_max = max(ex.reps_min, ex.reps_max - 2)
            ex.rest_seconds = max(90, ex.rest_seconds)

        modifications.append(
            "Sesión convertida a recuperación activa: máximo 2 series por ejercicio con RIR 4 (esfuerzo muy suave)."
        )

    # 3. Recalcular tiempo estimado de la sesión adaptada
    total_time = 0.0
    for ex in adj_session.exercises:
        reps_mid = (ex.reps_min + ex.reps_max) / 2
        set_duration = reps_mid * 4.0  # ~4s por repetición
        total_time += ex.sets * (set_duration + ex.rest_seconds)
    adj_session.est_minutes = max(10, round((total_time + 300) / 60))  # +5 min calentamiento

    return AutoregulatedSession(
        version=VERSION,
        original_name=session.name,
        session=adj_session,
        readiness_band=band,
        strategy=strategy,
        modifications=modifications,
        coach_advice=coach_advice,
    )
