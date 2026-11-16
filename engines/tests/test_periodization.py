from trania_engines.catalog import (
    AthleteProfile,
    load_default_catalog,
)
from trania_engines.periodization import (
    VERSION,
    generate_mesocycle,
)
from trania_engines.routine import generate_plan

CAT = load_default_catalog()


def base_routine():
    p = AthleteProfile(
        goal="hypertrophy",
        level="intermediate",
        days_per_week=4,
        session_minutes=60,
    )
    return generate_plan(p, CAT)


def test_mesocycle_5_weeks_structure():
    plan = base_routine()
    meso = generate_mesocycle(plan, total_weeks=5, goal="hypertrophy")

    assert meso.version == VERSION
    assert meso.total_weeks == 5
    assert len(meso.weeks) == 5

    # Semana 1: Intro
    w1 = meso.weeks[0]
    assert w1.week_number == 1
    assert w1.phase_name == "intro"
    assert w1.rir_target_offset == 1
    assert w1.volume_factor < 1.0

    # Semana 2: Acumulación
    w2 = meso.weeks[1]
    assert w2.phase_name == "accumulation"
    assert w2.rir_target_offset == 0

    # Semana 4: Intensificación
    w4 = meso.weeks[3]
    assert w4.phase_name == "intensification"
    assert w4.rir_target_offset == -1

    # Semana 5: Deload
    w5 = meso.weeks[4]
    assert w5.phase_name == "deload"
    assert w5.rir_target_offset == 2
    assert w5.volume_factor <= 0.60
    # Comprobar que en deload el volumen se recorta sustancialmente
    w2_total_sets = sum(ex.sets for s in w2.sessions for ex in s.exercises)
    w5_total_sets = sum(ex.sets for s in w5.sessions for ex in s.exercises)
    assert w5_total_sets < w2_total_sets * 0.7


def test_mesocycle_duration_limits():
    plan = base_routine()
    # Menos de 4 semanas se corrige a 5
    m_short = generate_mesocycle(plan, total_weeks=2)
    assert m_short.total_weeks == 5

    # 6 semanas válidas
    m_six = generate_mesocycle(plan, total_weeks=6)
    assert m_six.total_weeks == 6
    assert m_six.weeks[0].phase_name == "intro"
    assert m_six.weeks[-1].phase_name == "deload"


def test_volume_factor_for_week_matches_generated_mesocycle():
    from trania_engines.catalog import GeneratedPlan
    from trania_engines.periodization import generate_mesocycle, volume_factor_for_week

    base = GeneratedPlan(version="t", sessions=[], rationale=[], warnings=[], weekly_sets={})
    for total in range(4, 9):
        meso = generate_mesocycle(base, total_weeks=total)
        assert [volume_factor_for_week(w.week_number, total) for w in meso.weeks] == [w.volume_factor for w in meso.weeks]
    assert volume_factor_for_week(99, 5) == 0.55 and volume_factor_for_week(0, 5) == 0.85
