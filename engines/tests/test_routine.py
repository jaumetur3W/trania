import itertools

import pytest
from trania_engines.catalog import (
    EQUIPMENT,
    GOALS,
    LEVELS,
    SMALL_MUSCLES,
    AthleteProfile,
    load_default_catalog,
)
from trania_engines.routine import (
    MAX_DIFFICULTY,
    MAX_EXERCISES_PER_SESSION,
    MAX_SETS_PER_EXERCISE,
    MAX_MUSCLE_SETS_PER_SESSION,
    MIN_SETS_PER_EXERCISE,
    generate_plan,
)

CAT = load_default_catalog()
BY_ID = {e.id: e for e in CAT}


def prof(**kw):
    base = {
        "goal": "hypertrophy",
        "level": "intermediate",
        "days_per_week": 4,
        "session_minutes": 60,
    }
    base.update(kw)
    return AthleteProfile(**base)


def test_catalog_is_consistent():
    assert len(CAT) >= 50 and len({e.id for e in CAT}) == len(CAT)
    for e in CAT:
        assert e.equipment and set(e.equipment) <= set(EQUIPMENT)
        assert e.type in ("compound", "isolation") and e.difficulty in (1, 2, 3)
        assert e.reps_range[0] <= e.reps_range[1]
    # cada músculo tiene al menos un ejercicio de principiante: sin eso el principiante quedaría con huecos
    for m in {e.primary for e in CAT}:
        assert any(e.primary == m and e.difficulty == 1 for e in CAT), m


def test_is_deterministic():
    a, b = generate_plan(prof(), CAT), generate_plan(prof(), CAT)
    assert a == b


@pytest.mark.parametrize(
    "goal,level,days,minutes",
    list(itertools.product(GOALS, LEVELS, range(1, 8), (20, 45, 60, 90))),
)
def test_invariants_across_parameter_space(goal, level, days, minutes):
    p = prof(goal=goal, level=level, days_per_week=days, session_minutes=minutes)
    plan = generate_plan(p, CAT)
    assert 1 <= len(plan.sessions) <= 6
    assert plan.rationale and plan.warnings
    for s in plan.sessions:
        assert 1 <= len(s.exercises) <= MAX_EXERCISES_PER_SESSION
        ids = [pe.exercise_id for pe in s.exercises]
        assert len(ids) == len(set(ids)), "ejercicio repetido en la misma sesión"
        roles = [pe.role for pe in s.exercises]
        assert roles == sorted(roles, key=["main", "secondary", "accessory"].index), (
            "orden: principales primero"
        )
        for pe in s.exercises:
            ex = BY_ID[pe.exercise_id]
            assert MIN_SETS_PER_EXERCISE <= pe.sets <= MAX_SETS_PER_EXERCISE
            assert ex.difficulty <= MAX_DIFFICULTY[level]
            assert (
                pe.reps_min <= pe.reps_max and pe.rest_seconds > 0 and 0 <= pe.rir <= 4
            )
            if level == "beginner":
                assert pe.rir >= 2  # RIR base (>=1) + 1 por ser principiante
        if minutes >= 45:
            assert s.est_minutes <= minutes + 1


def test_time_budget_is_respected_or_warned():
    plan = generate_plan(prof(session_minutes=30), CAT)
    for s in plan.sessions:
        assert s.est_minutes <= 31 or any("más de los 30" in w for w in plan.warnings)


def test_limitations_and_equipment_exclude_exercises():
    plan = generate_plan(
        prof(
            limitations=frozenset({"knee", "lower_back"}),
            equipment=frozenset({"dumbbell", "bench", "bodyweight"}),
        ),
        CAT,
    )
    for s in plan.sessions:
        for pe in s.exercises:
            ex = BY_ID[pe.exercise_id]
            assert not ({"knee", "lower_back"} & set(ex.joint_stress)), ex.id
            assert set(ex.equipment) <= {"dumbbell", "bench", "bodyweight"}, ex.id
    assert any(d.code == "limitations" for d in plan.rationale)


def test_dislikes_and_preferences():
    base = generate_plan(prof(), CAT)
    first = base.sessions[0].exercises[0].exercise_id
    plan = generate_plan(prof(disliked=frozenset({first})), CAT)
    assert all(pe.exercise_id != first for s in plan.sessions for pe in s.exercises)
    plan2 = generate_plan(prof(preferred=frozenset({"machine-chest-press"})), CAT)
    assert any(
        pe.exercise_id == "machine-chest-press"
        for s in plan2.sessions
        for pe in s.exercises
    )


def test_goal_changes_prescription():
    s = generate_plan(prof(goal="strength"), CAT).sessions[0].exercises[0]
    h = generate_plan(prof(goal="hypertrophy"), CAT).sessions[0].exercises[0]
    assert s.rest_seconds > h.rest_seconds and s.reps_max <= h.reps_max


def test_evidence_based_rest_intervals_by_role_and_exercise():
    plan = generate_plan(prof(goal="hypertrophy", level="advanced", days_per_week=4, session_minutes=90), CAT)
    by_ex = {pe.exercise_id: pe for s in plan.sessions for pe in s.exercises}
    # Compuestos pesados y principales de hipertrofia entre 120 y 180 s (~150 s habitual)
    mains = [pe for s in plan.sessions for pe in s.exercises if pe.role == "main"]
    assert all(120 <= pe.rest_seconds <= 180 for pe in mains)
    if "barbell-back-squat" in by_ex:
        assert 150 <= by_ex["barbell-back-squat"].rest_seconds <= 180
    # Aislamientos >= 90 s (excepto core/peso corporal ligero de 60 s)
    accs = [pe for s in plan.sessions for pe in s.exercises if pe.role == "accessory"]
    assert all(pe.rest_seconds >= 60 for pe in accs)
    assert any(pe.rest_seconds == 90 for pe in accs)


def test_split_by_days():
    assert [
        len(generate_plan(prof(days_per_week=d), CAT).sessions)
        for d in (1, 2, 3, 4, 5, 6)
    ] == [1, 2, 3, 4, 5, 6]
    beginner = generate_plan(prof(level="beginner", days_per_week=6), CAT)
    assert len(beginner.sessions) == 4 and any(
        "principiantes" in w for w in beginner.warnings
    )
    assert len(generate_plan(prof(days_per_week=9), CAT).sessions) == 6


def test_volume_targets_met_with_enough_time():
    plan = generate_plan(
        prof(
            goal="hypertrophy",
            level="intermediate",
            days_per_week=4,
            session_minutes=90,
        ),
        CAT,
    )
    for m in ("chest", "lats", "quads", "hamstrings"):
        assert 10 <= plan.weekly_sets[m] <= 18, (m, plan.weekly_sets[m])


def test_bodyweight_only_still_generates_and_warns_about_gaps():
    plan = generate_plan(
        prof(level="beginner", equipment=frozenset({"bodyweight"})), CAT
    )
    assert plan.sessions and all(
        set(BY_ID[pe.exercise_id].equipment) == {"bodyweight"}
        for s in plan.sessions
        for pe in s.exercises
    )
    assert any("Sin ejercicio disponible" in w for w in plan.warnings)


def test_age_is_conservative():
    young = generate_plan(prof(age=30), CAT).sessions[0].exercises[0]
    old = generate_plan(prof(age=60), CAT).sessions[0].exercises[0]
    assert old.rir == young.rir + 1 and old.rest_seconds == young.rest_seconds + 15


def test_rationale_explains_decisions():
    codes = {
        d.code
        for d in generate_plan(prof(limitations=frozenset({"knee"})), CAT).rationale
    }
    assert {"split", "limitations", "volume", "prescription", "loads"} <= codes


def test_new_exercise_extends_library_without_engine_changes():
    from dataclasses import replace

    new = replace(
        BY_ID["lat-pulldown"], id="custom-neutral-pulldown", name="Jalón neutro"
    )
    plan = generate_plan(
        prof(preferred=frozenset({"custom-neutral-pulldown"})), CAT + [new]
    )
    assert any(
        pe.exercise_id == "custom-neutral-pulldown"
        for s in plan.sessions
        for pe in s.exercises
    )


def test_beginner_has_higher_rir_than_intermediate_for_same_prescription():
    b = (
        generate_plan(prof(level="beginner", days_per_week=3), CAT)
        .sessions[0]
        .exercises[0]
    )
    i = (
        generate_plan(prof(level="intermediate", days_per_week=3), CAT)
        .sessions[0]
        .exercises[0]
    )
    assert b.exercise_id != "" and b.rir >= i.rir


# ---------------------------------------------------------------- tiempo y notas de limitaciones
from trania_engines.notes import effective_limitations, interpret_note


def _plan(minutes, note=None, limitations=frozenset(), days=3):
    return generate_plan(
        AthleteProfile("hypertrophy", "intermediate", days, minutes, limitations=limitations, limitations_note=note),
        load_default_catalog(),
    )


def test_more_available_time_is_used_but_never_exceeded():
    short, long_ = _plan(60), _plan(90)
    assert sum(s.est_minutes for s in long_.sessions) > sum(s.est_minutes for s in short.sessions) + 30
    for minutes, plan in ((60, short), (90, long_)):
        assert all(s.est_minutes <= minutes for s in plan.sessions)
    assert any(d.code == "time_fill" for d in long_.rationale)


def test_time_fill_stops_at_max_useful_volume_and_says_so():
    plan = _plan(240)
    assert max(s.est_minutes for s in plan.sessions) < 120  # más tiempo no inventa series basura
    assert any("volumen semanal máximo" in w for w in plan.warnings)


def test_note_text_is_read_as_joint_limitations():
    r = interpret_note("Me operaron de la RODILLA derecha y a veces me duele el hombro. Lumbalgia ocasional")
    assert set(r.joints) == {"knee", "shoulder", "lower_back"} and "embarazo" not in r.red_flags
    assert interpret_note("Tendinitis en el codo; muñeca sensible").limitations == {"elbow", "wrist"}
    assert effective_limitations({"hip"}, "dolor de cuello") == {"hip", "neck"}


def test_explicit_negation_is_ignored_but_ambiguity_protects():
    assert interpret_note("Sin molestias en la rodilla").limitations == frozenset()
    assert interpret_note("No tengo dolor de hombro, pero me duele la rodilla").limitations == {"knee"}
    assert interpret_note("no puedo cargar el hombro").limitations == {"shoulder"}  # «no» sin «dolor/lesión»: protege
    assert interpret_note(None) == interpret_note("   ")


def test_plan_excludes_exercises_loading_a_joint_named_only_in_notes():
    cat = load_default_catalog()
    ids = {e.id for e in cat if "knee" in e.joint_stress}
    assert ids  # el catálogo tiene ejercicios que cargan la rodilla
    free = {pe.exercise_id for s in _plan(75).sessions for pe in s.exercises}
    noted = _plan(75, note="Tengo molestias en la rodilla")
    used = {pe.exercise_id for s in noted.sessions for pe in s.exercises}
    assert free & ids and not (used & ids)
    assert any(d.code == "limitations_note" and "rodilla" in d.message for d in noted.rationale)


def test_red_flags_and_unreadable_notes_are_surfaced_not_silenced():
    p = _plan(60, note="Estoy embarazada de 4 meses")
    assert any("embarazo" in w and "médico" in w for w in p.warnings)
    q = _plan(60, note="Prefiero entrenar por las mañanas")
    assert any("No se pudo interpretar" in w and "mañanas" in w for w in q.warnings)
    assert not any("No se pudo interpretar" in w for w in _plan(60, note="Sin molestias").warnings)


# ---------------------------------------------------------------- tiempo disponible y ejercicios por músculo
def _by_muscle(session):
    out: dict[str, int] = {}
    for pe in session.exercises:
        out[BY_ID[pe.exercise_id].primary] = out.get(BY_ID[pe.exercise_id].primary, 0) + 1
    return out


@pytest.mark.parametrize("days,minutes", [(3, 60), (3, 75), (4, 60), (4, 75), (5, 60)])
def test_sessions_last_about_what_was_asked(days, minutes):
    for s in generate_plan(prof(days_per_week=days, session_minutes=minutes), CAT).sessions:
        assert minutes - 10 <= s.est_minutes <= minutes, (s.name, s.est_minutes)


def test_big_muscles_get_two_exercises_when_there_is_time():
    plan = generate_plan(prof(days_per_week=3, session_minutes=90), CAT)
    for s in plan.sessions:
        big = {m: n for m, n in _by_muscle(s).items() if m not in SMALL_MUSCLES}
        assert all(n >= 2 for n in big.values()), (s.name, big)
    assert any(d.code == "second_exercise" for d in plan.rationale)


@pytest.mark.parametrize(
    "goal,level,days,minutes",
    list(itertools.product(GOALS, LEVELS, (2, 3, 4, 6), (45, 75, 120))),
)
def test_extra_time_never_means_unlimited_volume(goal, level, days, minutes):
    p = prof(goal=goal, level=level, days_per_week=days, session_minutes=minutes)
    plan = generate_plan(p, CAT)
    for s in plan.sessions:
        sets: dict[str, int] = {}
        for pe in s.exercises:
            sets[BY_ID[pe.exercise_id].primary] = sets.get(BY_ID[pe.exercise_id].primary, 0) + pe.sets
        # solo la plantilla puede pasar de ahí, con sus ejercicios de partida; el relleno nunca añade por encima
        for m, n in sets.items():
            if any("Añadido para" in pe.justification or "Segundo ejercicio" in pe.justification
                   for pe in s.exercises if BY_ID[pe.exercise_id].primary == m):
                assert n <= MAX_MUSCLE_SETS_PER_SESSION, (s.name, m, n)
