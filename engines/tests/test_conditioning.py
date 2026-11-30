import itertools

import pytest
from trania_engines.catalog import GOALS, JOINTS, MUSCLES
from trania_engines.conditioning import (
    _ACTIVATION,
    _CARDIO,
    MAX_CARDIO_MINUTES,
    build_cardio,
    build_warmup,
)

JOINTS_BY_NAME = {m.name: m.joints for m in (*_CARDIO, *(x for pool in _ACTIVATION.values() for x in pool))}


def test_activacion_segun_lo_que_se_entrena():
    upper = {m.name for m in build_warmup({"chest", "lats"})}
    lower = {m.name for m in build_warmup({"quads", "hamstrings"})}
    assert "Círculos de brazos" in upper and "Puente de glúteo en el suelo" not in upper
    assert "Puente de glúteo en el suelo" in lower and "Círculos de brazos" not in lower
    both = {m.name for m in build_warmup({"chest", "quads"})}
    assert {"Círculos de brazos", "Puente de glúteo en el suelo"} <= both   # ninguna zona se queda sin activar


@pytest.mark.parametrize("limitations", [set(c) for n in range(len(JOINTS) + 1) for c in itertools.combinations(JOINTS, n)])
def test_nunca_carga_una_zona_limitada(limitations):
    for muscles in ({"chest"}, {"quads"}, {"abs"}, set(MUSCLES)):
        warmup = build_warmup(muscles, limitations)
        assert len(warmup) >= 2 and warmup[-1].name == "Series de aproximación"
        assert len({m.name for m in warmup}) == len(warmup)
        assert not any(JOINTS_BY_NAME.get(m.name, frozenset()) & limitations for m in warmup)
    cardio = build_cardio(goal="hypertrophy", session_minutes=90, strength_minutes=60, limitations=limitations)
    if cardio:
        assert not any(JOINTS_BY_NAME[o] & limitations for o in cardio.options)


@pytest.mark.parametrize("goal", GOALS)
def test_el_cardio_solo_usa_el_tiempo_que_sobra(goal):
    for asked, strength in itertools.product(range(20, 181, 5), range(15, 121, 5)):
        c = build_cardio(goal=goal, session_minutes=asked, strength_minutes=strength)
        if asked - strength < 5:
            assert c is None
        else:
            assert c and 5 <= c.minutes <= min(asked - strength, MAX_CARDIO_MINUTES[goal]) and c.minutes % 5 == 0


def test_intensidad_prudente_y_sin_cardio_con_avisos_medicos():
    base = {"goal": "hypertrophy", "session_minutes": 90, "strength_minutes": 60}
    assert build_cardio(**base, level="intermediate", age=30).intensity == "moderada"
    assert build_cardio(**base, level="beginner").intensity == "suave"
    assert build_cardio(**base, age=55).intensity == "suave"
    assert build_cardio(**base, medical_warning=True) is None
    assert build_cardio(**{**base, "session_minutes": None}) is None
