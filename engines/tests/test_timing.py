"""Duración de sesión: 4 s por repetición + descansos + calentamiento, redondeada a múltiplos de 5."""
import pytest

from trania_engines.autoregulation import DailyWellnessInput, autoregulate_session
from trania_engines.catalog import AthleteProfile, load_default_catalog
from trania_engines.periodization import generate_mesocycle
from trania_engines.routine import generate_plan
from trania_engines.timing import estimate_minutes, raw_minutes, round_minutes

CAT = load_default_catalog()


def _spec(exercises):
    return [(e.sets, e.reps_min, e.reps_max, e.rest_seconds) for e in exercises]


def _plan(minutes=60, days=3, level="intermediate"):
    return generate_plan(AthleteProfile(goal="hypertrophy", level=level, days_per_week=days, session_minutes=minutes), CAT)


def test_redondeo_a_multiplos_de_5_la_mitad_sube():
    assert round_minutes(78) == 80          # el ejemplo del producto
    assert round_minutes(77) == 75
    assert round_minutes(77.5) == 80
    assert round_minutes(72.4) == 70
    assert round_minutes(80) == 80
    assert round_minutes(3) == 10           # nunca una sesión absurdamente corta


def test_cuenta_repeticiones_descansos_y_calentamiento():
    # 3 series de 10 reps: 3 × (10 × 4 s + 90 s) = 390 s = 6,5 min + 5 min de calentamiento
    assert raw_minutes([(3, 10, 10, 90)]) == pytest.approx(11.5)
    # el rango de repeticiones usa su punto medio: (8+12)/2 = 10
    assert raw_minutes([(3, 8, 12, 90)]) == pytest.approx(11.5)
    # el descanso cuenta: sin él serían 7 min, con él 11,5
    assert raw_minutes([(3, 10, 10, 0)]) == pytest.approx(7.0)
    # 6 ejercicios de 3 series x 10 reps con 90 s: 5 + 6 × 6,5 = 44 -> 45
    assert estimate_minutes([(3, 10, 10, 90)] * 6) == 45


def test_la_rutina_generada_usa_la_formula_y_cabe_en_el_tiempo_pedido():
    for minutes in (30, 45, 60, 90):
        for s in _plan(minutes).sessions:
            if not s.exercises:
                continue
            assert s.est_minutes % 5 == 0
            assert s.est_minutes == estimate_minutes(_spec(s.exercises))
            assert s.est_minutes <= minutes


def test_autorregulacion_y_periodizacion_recalculan_con_la_misma_formula():
    plan = _plan(60)
    res = autoregulate_session(plan.sessions[0], DailyWellnessInput(readiness_score=30, sleep_hours=4.0, soreness=4))
    assert res.session.est_minutes % 5 == 0
    assert res.session.est_minutes == estimate_minutes(_spec(res.session.exercises))

    meso = generate_mesocycle(plan, total_weeks=5, goal="hypertrophy")
    for week in meso.weeks:
        for s in week.sessions:
            assert s.est_minutes % 5 == 0
            assert s.est_minutes == estimate_minutes(_spec(s.exercises))
