"""Algoritmo de periodización de mesociclos en bloques (TranIA Intelligence).

Toma una rutina semanal base (GeneratedPlan) y genera una planificación de 4 a 6 semanas
con periodización ondulante/lineal estructurada:
1. Semana de introducción (calibración y RIR conservador).
2. Semanas de acumulación (sobrecarga progresiva y volumen ascendente).
3. Semana de intensificación (mayor cercanía al fallo técnico RIR 1-2).
4. Semana de descarga activa (deload: recorte de volumen del 40-50% para supercompensación).

Principios:
- Determinista y explicable: cada semana detalla sus objetivos y ajustes de volumen/RIR.
- Compatible con cualquier GeneratedPlan de la biblioteca TranIA.
"""

from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass, field

from trania_engines.catalog import GeneratedPlan, PlannedSession

VERSION = "periodization-1.0"


@dataclass
class MesocycleWeek:
    """Una semana estructurada dentro del mesociclo."""
    week_number: int
    phase_name: str     # "intro" | "accumulation" | "intensification" | "deload"
    phase_title: str    # "Introducción y calibración", etc.
    volume_factor: float
    rir_target_offset: int  # Diferencia respecto al RIR base (+1 más lejos, -1 más cerca)
    sessions: list[PlannedSession]
    objectives: list[str]


@dataclass
class MesocyclePlan:
    """Mesociclo completo periodizado a varias semanas."""
    version: str
    total_weeks: int
    goal: str
    weeks: list[MesocycleWeek]
    principles: list[str] = field(default_factory=list)


def volume_factor_for_week(week_number: int, total_weeks: int = 5) -> float:
    """Factor de volumen de una semana del mesociclo (1 = semana base). Misma regla que `generate_mesocycle`."""
    if total_weeks < 4 or total_weeks > 8:
        total_weeks = 5
    w = min(max(week_number, 1), total_weeks)
    if w == 1:
        return 0.85
    if w == total_weeks:
        return 0.55
    if w == total_weeks - 1:
        return 1.0
    return round(1.0 + (w - 1) * 0.05, 2)


def generate_mesocycle(
    base_plan: GeneratedPlan,
    total_weeks: int = 5,
    goal: str = "hypertrophy",
) -> MesocyclePlan:
    """Genera un mesociclo periodizado de 4, 5 o 6 semanas a partir de un plan base."""
    if total_weeks < 4 or total_weeks > 8:
        total_weeks = 5

    weeks: list[MesocycleWeek] = []

    # Configuración de fases según duración
    # Por ejemplo, para 5 semanas:
    # Sem 1: Intro (RIR +1, volumen 90%)
    # Sem 2: Acumulación 1 (RIR base, volumen 100%)
    # Sem 3: Acumulación 2 (RIR base, volumen 110%)
    # Sem 4: Intensificación (RIR -1, volumen 100%)
    # Sem 5: Deload (RIR +2, volumen 60%)

    for w in range(1, total_weeks + 1):
        is_first = (w == 1)
        is_last = (w == total_weeks)
        is_intensification = (w == total_weeks - 1 and total_weeks >= 4)

        if is_first:
            phase = "intro"
            title = "Semana 1 · Calibración y adaptación técnica"
            vol_factor = 0.85
            rir_offset = +1
            objs = [
                "Ajustar pesos de inicio sin llegar al fallo muscular.",
                "Consolidar la técnica y el rango de movimiento completo.",
                "Margen de seguridad: RIR conservador (+1 respecto a la rutina base).",
            ]
        elif is_last:
            phase = "deload"
            title = f"Semana {w} · Descarga activa (Deload)"
            vol_factor = 0.55
            rir_offset = +2
            objs = [
                "Reducción del ~45 % del volumen de series de trabajo.",
                "Disipar la fatiga articular y del sistema nervioso central.",
                "Consolidar adaptaciones musculares y preparar el siguiente mesociclo.",
            ]
        elif is_intensification:
            phase = "intensification"
            title = f"Semana {w} · Intensificación de esfuerzo"
            vol_factor = 1.0
            rir_offset = -1
            objs = [
                "Mayor cercanía al fallo técnico (RIR 1-2).",
                "Intentar récords de repeticiones con la carga consolidada.",
                "Mantener el volumen estable enfocándose en la calidad e intensidad de cada serie.",
            ]
        else:
            # Acumulación
            step = w - 1
            phase = "accumulation"
            vol_factor = 1.0 + (step * 0.05)
            title = f"Semana {w} · Acumulación y sobrecarga progresiva"
            rir_offset = 0
            objs = [
                "Aplicar sobrecarga progresiva (+1 repetición o subida de carga según doble progresión).",
                "Volumen óptimo de trabajo efectivo para estímulo hipertrófico.",
                "RIR programado según el objetivo de la rutina.",
            ]

        # Clonar y modular las sesiones de la semana
        week_sessions: list[PlannedSession] = []
        for s in base_plan.sessions:
            sess_copy = deepcopy(s)
            for ex in sess_copy.exercises:
                # Ajustar RIR
                ex.rir = max(0, min(4, ex.rir + rir_offset))

                # Ajustar series en deload o en acumulación alta
                if phase == "deload":
                    ex.sets = max(1, round(ex.sets * vol_factor))
                elif phase == "accumulation" and vol_factor >= 1.1 and ex.role == "main":
                    # Añadir 1 serie extra opcional en principales en pico de acumulación
                    ex.sets += 1

            # Recalcular minutos estimados
            total_time = 0.0
            for ex in sess_copy.exercises:
                reps_mid = (ex.reps_min + ex.reps_max) / 2
                set_duration = reps_mid * 4.0
                total_time += ex.sets * (set_duration + ex.rest_seconds)
            sess_copy.est_minutes = max(10, round((total_time + 300) / 60))
            week_sessions.append(sess_copy)

        weeks.append(
            MesocycleWeek(
                week_number=w,
                phase_name=phase,
                phase_title=title,
                volume_factor=round(vol_factor, 2),
                rir_target_offset=rir_offset,
                sessions=week_sessions,
                objectives=objs,
            )
        )

    principles = [
        "Periodización en bloques con fatiga controlada.",
        "Sobrecarga progresiva semana a semana en fases de acumulación.",
        "Descarga final obligatoria para evitar sobreentrenamiento y favorecer supercompensación.",
    ]

    return MesocyclePlan(
        version=VERSION,
        total_weeks=total_weeks,
        goal=goal,
        weeks=weeks,
        principles=principles,
    )
