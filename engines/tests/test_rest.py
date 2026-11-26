"""Descansos entre series: más largos en lo pesado y agotador, más cortos en lo ligero y metabólico."""

from trania_engines.catalog import AthleteProfile, load_default_catalog
from trania_engines.rest import MAX_REST, MIN_REST, recommended_rest
from trania_engines.routine import generate_plan


def test_strength_heavy_compound_gets_three_to_four_minutes():
    r = recommended_rest(goal="strength", kind="main", reps_min=3, exercise_rest=180)
    assert 180 <= r <= 240


def test_hypertrophy_compound_two_to_three_minutes_and_isolation_one_to_ninety_seconds():
    assert 120 <= recommended_rest(goal="hypertrophy", kind="main", reps_min=6, exercise_rest=150) <= 180
    assert 45 <= recommended_rest(goal="hypertrophy", kind="isolation", reps_min=10, exercise_rest=60) <= 90


def test_the_demand_of_the_exercise_matters_inside_the_same_role():
    deadlift = recommended_rest(goal="hypertrophy", kind="main", reps_min=6, exercise_rest=180)
    press = recommended_rest(goal="hypertrophy", kind="main", reps_min=6, exercise_rest=120)
    assert deadlift > press


def test_metabolic_goals_never_exceed_ninety_seconds():
    for goal in ("fat_loss", "reconditioning"):
        for kind in ("main", "secondary", "isolation"):
            assert recommended_rest(goal=goal, kind=kind, reps_min=8, exercise_rest=180) <= 90


def test_light_sets_rest_less_than_heavy_ones_and_everything_is_a_multiple_of_15_within_limits():
    heavy = recommended_rest(goal="hypertrophy", kind="main", reps_min=5, exercise_rest=150)
    light = recommended_rest(goal="hypertrophy", kind="main", reps_min=15, exercise_rest=150)
    assert heavy > light
    for goal in ("strength", "hypertrophy", "fat_loss", "reconditioning", "maintenance"):
        for kind in ("main", "secondary", "isolation"):
            for reps in (3, 6, 10, 15):
                for ex in (None, 45, 90, 180):
                    r = recommended_rest(goal=goal, kind=kind, reps_min=reps, exercise_rest=ex)
                    assert r % 15 == 0 and MIN_REST <= r <= MAX_REST


def test_generated_routines_use_it_and_stay_in_a_sensible_range():
    catalog = load_default_catalog()
    for goal in ("strength", "hypertrophy", "fat_loss"):
        plan = generate_plan(AthleteProfile(goal=goal, level="intermediate", days_per_week=4, session_minutes=75), catalog)
        rests = {e.rest_seconds for s in plan.sessions for e in s.exercises}
        assert len(rests) >= 3, f"{goal}: todos los ejercicios con el mismo descanso {rests}"   # ya no es una tabla fija
        assert all(MIN_REST <= r <= MAX_REST for r in rests)
    fat = generate_plan(AthleteProfile(goal="fat_loss", level="intermediate", days_per_week=4, session_minutes=75), catalog)
    assert max(e.rest_seconds for s in fat.sessions for e in s.exercises) <= 90
