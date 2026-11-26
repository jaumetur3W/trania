"""Generador de rutinas basado en reglas deportivas (sin ML ni APIs externas).

Principios:
- Determinista: mismas entradas -> misma rutina. Sin aleatoriedad.
- Explicable: cada decisión relevante se registra en `rationale`.
- Prudente: nunca prescribe cargas; solo series, repeticiones, descanso y RIR objetivo.
  Las limitaciones declaradas excluyen ejercicios; no es consejo médico ni clínico.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, replace

from .catalog import (
    SMALL_MUSCLES,
    AthleteProfile,
    Decision,
    ExerciseSpec,
    GeneratedPlan,
    PlannedExercise,
    PlannedSession,
)
from .notes import interpret_note

VERSION = "rules-1.2"  # 1.2: descansos basados en evidencia (90-180 s hipertrofia, 180-210+ s fuerza)
MAX_SETS_PER_EXERCISE, MIN_SETS_PER_EXERCISE = 5, 2
MAX_EXERCISES_PER_SESSION, MIN_EXERCISES_PER_SESSION = 8, 3
WORK_SECONDS_PER_SET = 45
WARMUP_MINUTES = 5
MAX_DIFFICULTY = {"beginner": 1, "intermediate": 2, "advanced": 3}
DISCLAIMER = (
    "Rutina orientativa generada con reglas deportivas. No sustituye la valoración de un profesional "
    "sanitario ni de un entrenador; ante dolor o molestias, detén el ejercicio y consulta."
)


@dataclass(frozen=True)
class Slot:
    muscle: str
    role: str  # main | secondary | accessory
    patterns: tuple[str, ...] = ()  # patrones preferidos, en orden


# ---------------------------------------------------------------- plantillas de sesión
_FB_A = (
    "Cuerpo completo A",
    [
        Slot("quads", "main", ("squat",)),
        Slot("chest", "main", ("horizontal_push",)),
        Slot("lats", "main", ("vertical_pull",)),
        Slot("hamstrings", "secondary", ("hinge",)),
        Slot("shoulders", "accessory", ("shoulder_abduction",)),
        Slot("abs", "accessory"),
    ],
)
_FB_B = (
    "Cuerpo completo B",
    [
        Slot("hamstrings", "main", ("hinge",)),
        Slot("shoulders", "main", ("vertical_push",)),
        Slot("upper_back", "main", ("horizontal_pull",)),
        Slot("quads", "secondary", ("lunge", "squat")),
        Slot("chest", "secondary", ("horizontal_push",)),
        Slot("biceps", "accessory"),
        Slot("triceps", "accessory"),
    ],
)
_UPPER = (
    "Tren superior",
    [
        Slot("chest", "main", ("horizontal_push",)),
        Slot("lats", "main", ("vertical_pull",)),
        Slot("shoulders", "secondary", ("vertical_push",)),
        Slot("upper_back", "secondary", ("horizontal_pull",)),
        Slot("biceps", "accessory"),
        Slot("triceps", "accessory"),
        Slot("rear_delts", "accessory"),
    ],
)
_LOWER = (
    "Tren inferior",
    [
        Slot("quads", "main", ("squat",)),
        Slot("hamstrings", "main", ("hinge",)),
        Slot("glutes", "secondary", ("hip_extension",)),
        Slot("quads", "accessory", ("knee_extension",)),
        Slot("hamstrings", "accessory", ("knee_flexion",)),
        Slot("calves", "accessory"),
        Slot("abs", "accessory"),
    ],
)
_PUSH = (
    "Empuje",
    [
        Slot("chest", "main", ("horizontal_push",)),
        Slot("shoulders", "main", ("vertical_push",)),
        Slot("chest", "secondary", ("horizontal_push", "fly")),
        Slot("shoulders", "accessory", ("shoulder_abduction",)),
        Slot("triceps", "accessory"),
    ],
)
_PULL = (
    "Tirón",
    [
        Slot("lats", "main", ("vertical_pull",)),
        Slot("upper_back", "main", ("horizontal_pull",)),
        Slot("lats", "secondary", ("vertical_pull", "shoulder_extension")),
        Slot("rear_delts", "accessory"),
        Slot("biceps", "accessory"),
    ],
)
_LEGS = (
    "Piernas",
    [
        Slot("quads", "main", ("squat",)),
        Slot("hamstrings", "main", ("hinge",)),
        Slot("glutes", "secondary", ("hip_extension",)),
        Slot("quads", "accessory", ("knee_extension", "lunge")),
        Slot("hamstrings", "accessory", ("knee_flexion",)),
        Slot("calves", "accessory"),
        Slot("abs", "accessory"),
    ],
)

SPLITS: dict[str, list] = {
    "full_body_2": [_FB_A, _FB_B],
    "full_body_3": [_FB_A, _FB_B, _FB_A],
    "upper_lower_4": [_UPPER, _LOWER, _UPPER, _LOWER],
    "upper_lower_push_pull_legs_5": [_UPPER, _LOWER, _PUSH, _PULL, _LEGS],
    "push_pull_legs_6": [_PUSH, _PULL, _LEGS, _PUSH, _PULL, _LEGS],
}
SPLIT_LABEL = {
    "full_body_2": "2 sesiones de cuerpo completo",
    "full_body_3": "3 sesiones de cuerpo completo",
    "upper_lower_4": "torso/pierna en 4 días",
    "upper_lower_push_pull_legs_5": "híbrido torso-pierna + empuje/tirón/pierna en 5 días",
    "push_pull_legs_6": "empuje/tirón/pierna dos veces por semana",
}


def choose_split(days: int, level: str) -> tuple[str, int, list[str]]:
    """Devuelve (clave de split, días efectivos, notas)."""
    notes: list[str] = []
    d = max(1, min(days, 6))
    if days > 6:
        notes.append(
            "Se limita a 6 días por semana para dejar al menos un día de descanso completo."
        )
    if d == 1:
        notes.append(
            "Con 1 día semanal el volumen y la frecuencia por músculo son limitados; se genera una sesión de cuerpo completo."
        )
        return "full_body_2", 1, notes
    if d == 2:
        return "full_body_2", 2, notes
    if d == 3:
        return "full_body_3", 3, notes
    if d == 4:
        return "upper_lower_4", 4, notes
    if d == 5:
        return (
            (
                "upper_lower_push_pull_legs_5"
                if level != "beginner"
                else "upper_lower_4"
            ),
            (5 if level != "beginner" else 4),
            (
                notes
                + (
                    [
                        "Para principiantes se recomienda empezar con 4 días como máximo: se usa torso/pierna en 4."
                    ]
                    if level == "beginner"
                    else []
                )
            ),
        )
    return (
        ("push_pull_legs_6" if level != "beginner" else "upper_lower_4"),
        (6 if level != "beginner" else 4),
        (
            notes
            + (
                [
                    "Para principiantes se recomienda empezar con 4 días como máximo: se usa torso/pierna en 4."
                ]
                if level == "beginner"
                else []
            )
        ),
    )


# ---------------------------------------------------------------- reglas por objetivo
_VOLUME = {  # (mín, máx) series semanales por músculo grande
    "hypertrophy": {
        "beginner": (6, 10),
        "intermediate": (10, 16),
        "advanced": (12, 20),
    },
    "strength": {"beginner": (6, 9), "intermediate": (8, 12), "advanced": (10, 15)},
    "fat_loss": {"beginner": (6, 10), "intermediate": (8, 12), "advanced": (10, 14)},
    "reconditioning": {
        "beginner": (4, 8),
        "intermediate": (6, 10),
        "advanced": (8, 12),
    },
    "maintenance": {"beginner": (4, 8), "intermediate": (4, 8), "advanced": (6, 10)},
}
# (reps, descanso base s, RIR) por objetivo y tipo/rol según literatura (NSCA / Singer et al. 2024)
_PRESCRIPTION = {
    "strength": {
        "main": ((3, 6), 210, 2),
        "secondary": ((5, 8), 180, 2),
        "isolation": ((8, 12), 120, 2),
    },
    "hypertrophy": {
        "main": ((6, 10), 150, 2),
        "secondary": ((8, 12), 120, 2),
        "isolation": ((10, 15), 90, 1),
    },
    "fat_loss": {
        "main": ((8, 12), 120, 2),
        "secondary": ((10, 15), 90, 2),
        "isolation": ((12, 15), 60, 2),
    },
    "reconditioning": {
        "main": ((10, 15), 90, 3),
        "secondary": ((10, 15), 75, 3),
        "isolation": ((12, 15), 60, 3),
    },
    "maintenance": {
        "main": ((6, 10), 150, 3),
        "secondary": ((8, 12), 120, 3),
        "isolation": ((10, 12), 90, 3),
    },
}
_BASE_SETS = {"main": 3, "secondary": 3, "accessory": 2}
_ROLE_ORDER = {"main": 0, "secondary": 1, "accessory": 2}


def _eligible(ex: ExerciseSpec, p: AthleteProfile) -> bool:
    equip_ok = all(e in p.equipment or e == "bodyweight" for e in ex.equipment)
    return (
        equip_ok
        and ex.difficulty <= MAX_DIFFICULTY[p.level]
        and ex.id not in p.disliked
        and not (set(ex.joint_stress) & p.limitations)
    )


def _est_minutes(exs: list[PlannedExercise]) -> float:
    return WARMUP_MINUTES + sum(
        e.sets * (WORK_SECONDS_PER_SET + e.rest_seconds) / 60 for e in exs
    )


def _credit(ex: ExerciseSpec, sets: int) -> dict[str, float]:
    out = {ex.primary: float(sets)}
    for m in ex.secondary:
        out[m] = out.get(m, 0.0) + 0.5 * sets
    return out


def _prescribe(
    ex: ExerciseSpec, slot: Slot, p: AthleteProfile, notes: list[Decision]
) -> tuple[int, int, int, int]:
    kind = (
        "isolation"
        if ex.type == "isolation"
        else slot.role
        if slot.role in ("main", "secondary")
        else "secondary"
    )
    (g_lo, g_hi), rest, rir = _PRESCRIPTION[p.goal][kind]
    if p.goal == "strength":
        rest = max(rest, min(300, ex.rest_seconds + 30))
    elif p.goal in ("hypertrophy", "maintenance"):
        if ex.rest_seconds <= 60:
            rest = min(rest, 90 if ex.type == "compound" else 60)
        elif kind == "main":
            rest = max(rest, ex.rest_seconds)
        elif kind == "secondary":
            rest = max(rest, min(150, ex.rest_seconds))
    lo, hi = max(g_lo, ex.reps_range[0]), min(g_hi, ex.reps_range[1])
    if (
        lo > hi
    ):  # el rango propio del ejercicio no solapa con el del objetivo: manda el del ejercicio
        lo, hi = ex.reps_range
        notes.append(
            Decision(
                "reps_exercise_range",
                f"{ex.name}: se usa su rango propio ({lo}-{hi}) por no coincidir con el del objetivo.",
            )
        )
    if p.level == "beginner":
        rir += 1
    if p.age is not None and p.age >= 50:
        rir += 1
        rest += 15
    return lo, hi, rest, min(rir, 4)


def generate_plan(
    profile: AthleteProfile, catalog: list[ExerciseSpec]
) -> GeneratedPlan:
    rationale: list[Decision] = []
    warnings: list[str] = []
    reading = interpret_note(profile.limitations_note)
    if reading.limitations - profile.limitations:
        profile = replace(profile, limitations=profile.limitations | reading.limitations)
    key, days, notes = choose_split(profile.days_per_week, profile.level)
    warnings.extend(notes)
    templates = (
        SPLITS[key][:days] if key != "full_body_2" or days == 2 else [SPLITS[key][0]]
    )
    rationale.append(
        Decision(
            "split",
            f"Estructura semanal: {SPLIT_LABEL[key]}, elegida para {profile.days_per_week} "
            f"día(s) disponibles y nivel {profile.level}.",
        )
    )

    names = {"knee": "rodilla", "shoulder": "hombro", "lower_back": "zona lumbar/espalda", "elbow": "codo",
             "wrist": "muñeca", "hip": "cadera", "neck": "cuello"}
    if reading.joints:
        rationale.append(
            Decision(
                "limitations_note",
                "Tus notas mencionan "
                + "; ".join(f"{names[j]} («{'», «'.join(w)}»)" for j, w in reading.joints.items())
                + ": se protegen esas zonas igual que si las hubieras marcado.",
            )
        )
    if reading.red_flags:
        warnings.append(
            "Tus notas mencionan " + ", ".join(reading.red_flags)
            + ". TranIA no puede valorarlo: consulta con tu médico antes de seguir esta rutina y avisa a tu entrenador."
        )
    if reading.unrecognized:
        warnings.append(
            "No se pudo interpretar automáticamente tu nota sobre limitaciones; tu entrenador debe revisarla: "
            f"«{(profile.limitations_note or '').strip()[:200]}». Marca la articulación afectada en las limitaciones para que se tenga en cuenta."
        )

    pool = sorted((e for e in catalog), key=lambda e: e.id)
    eligible = [e for e in pool if _eligible(e, profile)]
    excluded_by_limit = [e for e in pool if set(e.joint_stress) & profile.limitations]
    if profile.limitations:
        rationale.append(
            Decision(
                "limitations",
                "Por las limitaciones declaradas ("
                + ", ".join(sorted(profile.limitations))
                + f") se excluyen {len(excluded_by_limit)} ejercicio(s) que cargan esas articulaciones.",
            )
        )
    if profile.disliked:
        rationale.append(
            Decision(
                "dislikes",
                f"Se evitan {len(profile.disliked)} ejercicio(s) marcados como no deseados.",
            )
        )

    used: set[str] = set()
    sessions: list[PlannedSession] = []
    meta: list[list[tuple[ExerciseSpec, Slot]]] = []
    for name, slots in templates:
        sess = PlannedSession(name=name, focus=sorted({s.muscle for s in slots}))
        chosen: list[tuple[ExerciseSpec, Slot]] = []
        for slot in slots:
            ex = _pick(slot, eligible, used, profile, chosen)
            if ex is None:
                warnings.append(
                    f"Sin ejercicio disponible para {slot.muscle} en «{name}» con el material/limitaciones indicados."
                )
                continue
            used.add(ex.id)
            chosen.append((ex, slot))
        chosen.sort(
            key=lambda t: _ROLE_ORDER[t[1].role]
        )  # sort estable: compuestos principales primero
        for ex, slot in chosen:
            lo, hi, rest, rir = _prescribe(ex, slot, profile, rationale)
            sess.exercises.append(
                PlannedExercise(
                    exercise_id=ex.id,
                    sets=_BASE_SETS[slot.role],
                    reps_min=lo,
                    reps_max=hi,
                    rest_seconds=rest,
                    rir=rir,
                    role=slot.role,
                    justification=_why(ex, slot, profile),
                )
            )
        sessions.append(sess)
        meta.append(chosen)

    by_id = {e.id: e for e in pool}
    _fit_time(sessions, profile, rationale, warnings)
    _tune_volume(sessions, by_id, profile, rationale, warnings)
    _fit_time(
        sessions, profile, rationale, warnings, quiet=True
    )  # el ajuste de volumen no debe romper el tiempo
    _fill_time(sessions, by_id, eligible, used, profile, rationale, warnings)

    weekly: dict[str, float] = defaultdict(float)
    for s in sessions:
        s.est_minutes = round(_est_minutes(s.exercises))
        for pe in s.exercises:
            for m, v in _credit(by_id[pe.exercise_id], pe.sets).items():
                weekly[m] += v

    rir_note = {
        "strength": "Fuerza: series pesadas de pocas repeticiones con descansos largos (180–210+ s en básicos).",
        "hypertrophy": "Hipertrofia: rangos moderados de repeticiones, cercanía al fallo controlada y descansos de 90–180 s (120–180 s en compuestos).",
        "fat_loss": "Pérdida de grasa: descansos moderados-cortos (60–120 s) para mantener masa muscular y densidad.",
        "reconditioning": "Reacondicionamiento: lejos del fallo y técnica por delante de la carga.",
        "maintenance": "Mantenimiento: volumen reducido con calidad técnica y descansos de 90–150 s.",
    }[profile.goal]
    rationale.append(
        Decision(
            "prescription",
            rir_note
            + (
                " Principiante: RIR objetivo +1 por seguridad."
                if profile.level == "beginner"
                else ""
            ),
        )
    )
    if profile.age is not None and profile.age >= 50:
        rationale.append(
            Decision(
                "age",
                "Edad ≥ 50: criterio conservador (RIR +1 y 15 s más de descanso).",
            )
        )
    rationale.append(
        Decision(
            "loads",
            "TranIA no prescribe cargas al generar: la carga inicial se ajusta con las primeras sesiones según el RIR objetivo.",
        )
    )

    for m, v in sorted(weekly.items()):
        lo, hi = _target(profile, m)
        if v < lo * 0.8 and m in {s.muscle for t in templates for s in t[1]}:
            warnings.append(
                f"Volumen semanal de {m} ({v:.0f} series) por debajo del objetivo ({lo}-{hi}); limitado por días/tiempo disponibles."
            )
    freq = defaultdict(int)
    for s in sessions:
        for m in {by_id[pe.exercise_id].primary for pe in s.exercises}:
            freq[m] += 1
    low_freq = [m for m, f in freq.items() if f < 2 and m not in SMALL_MUSCLES]
    if low_freq and profile.goal in ("hypertrophy", "strength"):
        warnings.append(
            "Frecuencia semanal de 1 sesión para: "
            + ", ".join(sorted(low_freq))
            + ". Más días mejorarían el estímulo."
        )
    warnings.append(DISCLAIMER)
    return GeneratedPlan(
        VERSION, sessions, dict(sorted(weekly.items())), rationale, warnings
    )


def _pick(
    slot: Slot,
    eligible: list[ExerciseSpec],
    used: set[str],
    p: AthleteProfile,
    chosen: list[tuple[ExerciseSpec, Slot]],
) -> ExerciseSpec | None:
    in_session = {e.id for e, _ in chosen}
    cands = [e for e in eligible if e.primary == slot.muscle and e.id not in in_session]
    if slot.role == "main":
        cands = [e for e in cands if e.type == "compound"] or cands
    elif slot.role == "accessory":
        cands = [e for e in cands if e.type == "isolation"] or cands

    def rank(e: ExerciseSpec):
        pat = (
            slot.patterns.index(e.pattern)
            if e.pattern in slot.patterns
            else len(slot.patterns)
        )
        reused = 1 if e.id in used else 0  # variedad dentro del plan
        pref = 0 if e.id in p.preferred else 1
        return (
            pat,
            pref,
            reused,
            -e.difficulty if p.level == "advanced" else e.difficulty,
            e.id,
        )

    return min(cands, key=rank) if cands else None


def _why(ex: ExerciseSpec, slot: Slot, p: AthleteProfile) -> str:
    base = {
        "main": "ejercicio principal",
        "secondary": "ejercicio complementario",
        "accessory": "trabajo accesorio",
    }[slot.role]
    extra = " (preferido por el usuario)" if ex.id in p.preferred else ""
    return f"{base.capitalize()} de {slot.muscle}; patrón {ex.pattern}, nivel {ex.difficulty} compatible con {p.level}{extra}."


def _target(p: AthleteProfile, muscle: str) -> tuple[int, int]:
    lo, hi = _VOLUME[p.goal][p.level]
    if muscle in SMALL_MUSCLES:
        lo, hi = max(2, round(lo * 0.6)), max(4, round(hi * 0.6))
    return lo, hi


def _fit_time(
    sessions: list[PlannedSession],
    p: AthleteProfile,
    rationale: list[Decision],
    warnings: list[str],
    quiet: bool = False,
) -> None:
    for s in sessions:
        # 1) quitar accesorios, 2) quitar secundarios, 3) reducir series. Nunca menos de MIN ejercicios.
        while _est_minutes(s.exercises) > p.session_minutes:
            removable = [e for e in s.exercises if e.role != "main"]
            if len(s.exercises) > MIN_EXERCISES_PER_SESSION and removable:
                victim = max(
                    removable, key=lambda e: (_ROLE_ORDER[e.role], e.exercise_id)
                )
                s.exercises.remove(victim)
                if not quiet:
                    rationale.append(
                        Decision(
                            "time_trim",
                            f"«{s.name}»: se retira un ejercicio {victim.role} para ajustarse a {p.session_minutes} min.",
                        )
                    )
                continue
            reducible = [e for e in s.exercises if e.sets > MIN_SETS_PER_EXERCISE]
            if reducible:
                max(reducible, key=lambda e: (e.sets, _ROLE_ORDER[e.role])).sets -= 1
                continue
            warnings.append(
                f"«{s.name}» dura ~{round(_est_minutes(s.exercises))} min, más de los {p.session_minutes} min disponibles (mínimo seguro alcanzado)."
            )
            break


FILL_SETS_SOFT_CAP = 4  # antes de pasar a 5 series se prefiere añadir otro ejercicio (más variedad)
FILL_MIN_SPARE_MINUTES = 8  # por debajo de esto no merece la pena añadir nada


def _fill_time(
    sessions: list[PlannedSession],
    by_id: dict[str, ExerciseSpec],
    eligible: list[ExerciseSpec],
    used: set[str],
    p: AthleteProfile,
    rationale: list[Decision],
    warnings: list[str],
) -> None:
    """Si el usuario dispone de más tiempo del que ocupa la plantilla, lo aprovecha sin pasarse del volumen útil.

    Añade series o un ejercicio accesorio al músculo más corto de volumen semanal (respecto a su máximo recomendado).
    Nunca supera ese máximo: el tiempo que sobre es mejor dedicarlo a calentar, movilidad o cardio que a series basura.
    """

    def weekly() -> dict[str, float]:
        w: dict[str, float] = defaultdict(float)
        for s in sessions:
            for pe in s.exercises:
                for m, v in _credit(by_id[pe.exercise_id], pe.sets).items():
                    w[m] += v
        return w

    added_sets = added_ex = 0
    for _ in range(80):  # cota de seguridad; cada vuelta añade algo o termina
        w = weekly()
        progressed = False
        # la sesión con más tiempo libre primero: reparte el trabajo en vez de cargar la primera
        for s in sorted(sessions, key=lambda x: (_est_minutes(x.exercises), x.name)):
            if not s.exercises or p.session_minutes - _est_minutes(s.exercises) < FILL_MIN_SPARE_MINUTES:
                continue
            muscles = sorted(
                {by_id[pe.exercise_id].primary for pe in s.exercises},
                key=lambda m: (w[m] / _target(p, m)[1], m),
            )
            for m in muscles:
                if w[m] >= _target(p, m)[1]:
                    break  # el más corto ya llega al máximo: los demás también
                mine = [pe for pe in s.exercises if by_id[pe.exercise_id].primary == m]
                grow = [pe for pe in mine if pe.sets < FILL_SETS_SOFT_CAP]
                if grow:
                    pe = min(grow, key=lambda e: (e.sets, _ROLE_ORDER[e.role]))
                    pe.sets += 1
                    if _est_minutes(s.exercises) <= p.session_minutes:
                        added_sets += 1
                        progressed = True
                        break
                    pe.sets -= 1
                if len(s.exercises) < MAX_EXERCISES_PER_SESSION:
                    slot = Slot(m, "accessory")
                    ex = _pick(slot, eligible, used, p, [(by_id[pe.exercise_id], slot) for pe in s.exercises])
                    if ex is not None:
                        lo, hi, rest, rir = _prescribe(ex, slot, p, rationale)
                        new = PlannedExercise(ex.id, _BASE_SETS["accessory"], lo, hi, rest, rir, "accessory",
                                              _why(ex, slot, p) + " Añadido para aprovechar el tiempo disponible.")
                        s.exercises.append(new)
                        if _est_minutes(s.exercises) <= p.session_minutes:
                            used.add(ex.id)
                            added_ex += 1
                            progressed = True
                            break
                        s.exercises.remove(new)
                grow = [pe for pe in mine if pe.sets < MAX_SETS_PER_EXERCISE]
                if grow:
                    pe = min(grow, key=lambda e: (e.sets, _ROLE_ORDER[e.role]))
                    pe.sets += 1
                    if _est_minutes(s.exercises) <= p.session_minutes:
                        added_sets += 1
                        progressed = True
                        break
                    pe.sets -= 1
            if progressed:
                break
        if not progressed:
            break
    for s in sessions:
        s.exercises.sort(key=lambda e: _ROLE_ORDER[e.role])  # sort estable: principales primero
    if added_sets or added_ex:
        rationale.append(
            Decision(
                "time_fill",
                f"Con {p.session_minutes} min por sesión se aprovecha el tiempo: +{added_sets} serie(s) y "
                f"+{added_ex} ejercicio(s) accesorio(s), sin superar el volumen semanal máximo recomendado.",
            )
        )
    spare = [s for s in sessions if s.exercises and p.session_minutes - _est_minutes(s.exercises) >= 15]
    if spare:
        warnings.append(
            f"Con {p.session_minutes} min disponibles, «{spare[0].name}» dura ~{round(_est_minutes(spare[0].exercises))} min: "
            "ya cubre el volumen semanal máximo recomendado. Más series no darían mejor resultado; "
            "usa el tiempo sobrante para calentar mejor, movilidad o cardio suave."
        )


def _tune_volume(
    sessions: list[PlannedSession],
    by_id: dict[str, ExerciseSpec],
    p: AthleteProfile,
    rationale: list[Decision],
    warnings: list[str],
) -> None:
    def weekly() -> dict[str, float]:
        w: dict[str, float] = defaultdict(float)
        for s in sessions:
            for pe in s.exercises:
                for m, v in _credit(by_id[pe.exercise_id], pe.sets).items():
                    w[m] += v
        return w

    trained = {by_id[pe.exercise_id].primary for s in sessions for pe in s.exercises}
    for _ in range(60):  # cota de seguridad; el bucle es monótono y termina antes
        w = weekly()
        changed = False
        for m in sorted(trained):
            lo, hi = _target(p, m)
            if w[m] < lo:
                cands = [
                    (s, pe)
                    for s in sessions
                    for pe in s.exercises
                    if by_id[pe.exercise_id].primary == m
                    and pe.sets < MAX_SETS_PER_EXERCISE
                ]
                for s, pe in sorted(
                    cands, key=lambda t: (t[1].sets, _ROLE_ORDER[t[1].role], t[0].name)
                ):
                    pe.sets += 1
                    if _est_minutes(s.exercises) > p.session_minutes:
                        pe.sets -= 1
                        continue
                    changed = True
                    break
            elif w[m] > hi:
                cands = [
                    pe
                    for s in sessions
                    for pe in s.exercises
                    if by_id[pe.exercise_id].primary == m
                    and pe.sets > MIN_SETS_PER_EXERCISE
                ]
                if cands:
                    max(cands, key=lambda e: (e.sets, -_ROLE_ORDER[e.role])).sets -= 1
                    changed = True
        if not changed:
            break
    w = weekly()
    summary = ", ".join(f"{m} {w[m]:.0f}" for m in sorted(trained))
    rationale.append(
        Decision(
            "volume",
            f"Series semanales efectivas por músculo (secundarios cuentan 0,5): {summary}. "
            f"Objetivo para {p.goal}/{p.level} en músculos grandes: {_VOLUME[p.goal][p.level][0]}-{_VOLUME[p.goal][p.level][1]}.",
        )
    )
