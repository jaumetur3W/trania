from trania_engines.autoregulation import (
    VERSION,
    DailyWellnessInput,
    autoregulate_session,
)
from trania_engines.catalog import PlannedExercise, PlannedSession


def sample_session() -> PlannedSession:
    return PlannedSession(
        name="Torso A",
        focus=["chest", "lats", "shoulders"],
        exercises=[
            PlannedExercise("bench-press", sets=4, reps_min=6, reps_max=8, rest_seconds=120, rir=2, role="main", justification="Compuesto"),
            PlannedExercise("barbell-row", sets=4, reps_min=8, reps_max=10, rest_seconds=90, rir=2, role="secondary", justification="Tirón"),
            PlannedExercise("lateral-raises", sets=3, reps_min=12, reps_max=15, rest_seconds=60, rir=1, role="accessory", justification="Aislamiento"),
        ],
        est_minutes=60,
    )


def test_autoregulation_optimal_readiness():
    sess = sample_session()
    wellness = DailyWellnessInput(readiness_score=90, sleep_hours=8.0, soreness=1)
    res = autoregulate_session(sess, wellness)

    assert res.version == VERSION
    assert res.readiness_band == "optimal"
    assert res.strategy == "full_capacity"
    assert len(res.modifications) == 0
    assert "Excelente estado" in res.coach_advice
    assert res.session.exercises[0].rir == 2
    assert res.session.exercises[0].sets == 4


def test_autoregulation_moderate_with_soreness():
    sess = sample_session()
    wellness = DailyWellnessInput(
        readiness_score=60,
        soreness=3,
        sore_muscles=("shoulders",),
    )
    res = autoregulate_session(sess, wellness)

    assert res.readiness_band == "moderate"
    assert res.strategy == "standard"
    # El accesorio de hombros (lateral-raises) se reduce de 3 a 2 series
    assert res.session.exercises[2].sets == 2
    assert len(res.modifications) == 1


def test_autoregulation_low_readiness():
    sess = sample_session()
    wellness = DailyWellnessInput(readiness_score=40, soreness=3, stress=4, sleep_hours=5.5)
    res = autoregulate_session(sess, wellness)

    assert res.readiness_band == "low"
    assert res.strategy == "reduced_volume"
    # RIR aumenta en +1 para todos
    assert res.session.exercises[0].rir == 3
    assert res.session.exercises[1].rir == 3
    # Descanso aumenta en 20s en compuestos
    assert res.session.exercises[0].rest_seconds == 140
    # Accesorio se reduce de 3 a 2 series
    assert res.session.exercises[2].sets == 2
    assert any("RIR objetivo" in m for m in res.modifications)


def test_autoregulation_critical_readiness():
    sess = sample_session()
    wellness = DailyWellnessInput(readiness_score=20, soreness=5, stress=5, sleep_hours=3.5)
    res = autoregulate_session(sess, wellness)

    assert res.readiness_band == "critical"
    assert res.strategy == "active_recovery"
    # Máximo 2 series, RIR 4
    for ex in res.session.exercises:
        assert ex.sets <= 2
        assert ex.rir == 4
    assert any("recuperación activa" in m for m in res.modifications)
