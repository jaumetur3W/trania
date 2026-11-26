from datetime import date, timedelta

import pytest

from trania_engines.progression import (
    ExerciseContext,
    Prescription,
    SessionPerformance,
    SetRecord,
    epley_1rm,
    evaluate_adherence,
    evaluate_exercise,
    evaluate_set,
    fatigue_signals,
    set_records,
)

P = Prescription(sets=3, reps_min=6, reps_max=10, rir_target=2)
D0 = date(2026, 1, 5)


def sess(i, reps, w=60.0, rir=2, feeling=3, n=3, warm=False):
    sets = [
        SetRecord(r, w, rir) for r in (reps if isinstance(reps, list) else [reps] * n)
    ]
    if warm:
        sets.insert(0, SetRecord(12, w * 0.5, None, None, True))
    return SessionPerformance(D0 + timedelta(days=3 * i), tuple(sets), feeling)


def ev(history, ctx=None, goal="hypertrophy", p=P):
    return evaluate_exercise(history, p, goal, ctx)


def test_epley_and_records():
    assert epley_1rm(100, 1) == 100 and epley_1rm(100, 10) == 133.33
    assert (
        epley_1rm(100, 13) is None
        and epley_1rm(0, 5) is None
        and epley_1rm(50, 0) is None
    )
    assert set_records(80, 5) == {"max_weight": 80.0, "est_1rm": 93.33}
    assert set_records(0, 15) == {"max_reps": 15.0}
    assert set_records(80, 0) == {}


def test_no_history_or_few_sets_never_progress():
    assert ev([]).kind == "insufficient_data"
    r = ev([sess(0, 10, n=1)])
    assert r.kind == "maintain" and r.confidence == "low"


def test_warmup_sets_are_ignored():
    r = ev([sess(0, 10, warm=True), sess(1, 10, warm=True)])
    assert r.kind == "increase_load" and r.from_kg == 60.0


def test_increase_requires_two_sessions_at_the_top():
    first = ev([sess(0, 8), sess(1, 10)])
    assert (
        first.kind == "maintain"
        and "una sesión más" in first.message
        and first.to_kg == 60.0
    )
    second = ev([sess(0, 8), sess(1, 10), sess(2, 10)])
    assert (
        second.kind == "increase_load"
        and second.to_kg == 62.5
        and second.confidence == "high"
    )
    assert second.reasons and second.target_reps == (6, 10)


def test_lower_body_gets_bigger_steps_and_respects_step_size():
    r = ev(
        [sess(0, 10, 100), sess(1, 10, 100)],
        ExerciseContext(load_step_kg=2.5, lower_body=True),
    )
    assert r.to_kg == 105.0
    r2 = ev([sess(0, 10, 20), sess(1, 10, 20)], ExerciseContext(load_step_kg=1.0))
    assert r2.to_kg == 21.0  # al menos un salto de carga


def test_never_increase_when_goals_not_met():
    # reps por debajo del mínimo -> mantener; dos sesiones -> bajar
    one = ev([sess(0, 8), sess(1, 4)])
    assert one.kind == "maintain"
    two = ev([sess(0, 4), sess(1, 4)])
    assert two.kind == "decrease_load" and two.to_kg == 57.5


def test_never_increase_with_fatigue_even_at_the_top():
    hist = [sess(0, 10, feeling=2), sess(1, 10, feeling=2), sess(2, 10, feeling=2)]
    r = ev(hist)
    assert (
        r.kind != "increase_load"
        and r.kind in ("decrease_volume", "deload")
        and r.set_delta == -1
    )
    assert any("sensación" in x for x in r.reasons)


def test_grinding_at_the_top_blocks_increase():
    # una sola sesión muy dura: consolidar antes de subir
    one = ev([sess(0, 8, rir=2), sess(1, 10, rir=0)])
    assert (
        one.kind == "maintain" and "más esfuerzo" in one.message and one.to_kg == 60.0
    )
    # dos sesiones muy duras seguidas son una señal de fatiga: se baja volumen y no se sube nada
    two = ev([sess(0, 10, rir=0), sess(1, 10, rir=0)])
    assert (
        two.kind == "decrease_volume"
        and two.set_delta == -1
        and any("esfuerzo" in x for x in two.reasons)
    )


def test_performance_drop_triggers_deload_without_increase():
    hist = [sess(0, 10, 60), sess(1, 10, 60), sess(2, 8, 50), sess(3, 8, 50)]
    r = ev(hist)
    assert (
        r.kind == "deload" and r.to_kg == 45.0 and any("caída" in x for x in r.reasons)
    )


def test_within_range_adds_reps():
    r = ev([sess(0, 7), sess(1, 8)])
    assert r.kind == "add_reps" and r.target_reps == (9, 10)


def test_too_easy_for_two_sessions_suggests_increase():
    r = ev([sess(0, 8, rir=4), sess(1, 8, rir=4)])
    assert r.kind == "increase_load" and any("RIR" in x for x in r.reasons)


def test_bodyweight_progresses_with_variant_not_load():
    ctx = ExerciseContext(bodyweight=True)
    r = ev(
        [SessionPerformance(D0, tuple(SetRecord(10, 0, 2) for _ in range(3)), 3)], ctx
    )
    assert r.kind == "add_reps" and r.to_kg is None


def test_stagnation_changes_rep_range_then_substitutes():
    flat = [sess(i, 8, 60) for i in range(4)]
    r = ev(flat)
    assert r.kind == "change_rep_range" and r.target_reps is not None
    longer = ev([sess(i, 8, 60) for i in range(6)])
    assert longer.kind == "substitute"


def test_fatigue_signals_listing():
    assert fatigue_signals([sess(0, 8, feeling=1)], P)
    assert not fatigue_signals([sess(0, 8), sess(1, 8)], P)


def test_adherence_review():
    today = date(2026, 3, 1)
    four_of_six = [today - timedelta(days=d) for d in (1, 3, 8, 10)]
    r = evaluate_adherence(3, four_of_six, today)
    assert (
        r
        and r.kind == "review_plan"
        and r.confidence == "medium"
        and "4 de 6" in r.message
    )
    five_of_six = [today - timedelta(days=d) for d in (1, 3, 5, 8, 10)]
    assert evaluate_adherence(3, five_of_six, today) is None  # 83 %: no molestar
    few = evaluate_adherence(4, [today - timedelta(days=2)], today)
    assert few and few.confidence == "high" and "1 de 8" in few.message
    assert evaluate_adherence(0, [], today) is None
    assert (
        evaluate_adherence(3, [today - timedelta(days=30)], today).kind == "review_plan"
    )  # fuera de la ventana


@pytest.mark.parametrize("hist_len", range(8))
def test_invariants_never_increase_without_confirmation_or_with_misses(hist_len):
    for reps in (3, 5, 7, 9, 10):
        hist = [sess(i, reps) for i in range(hist_len)]
        r = ev(hist)
        if r.kind == "increase_load":
            assert hist_len >= 2 and reps >= 10 or r.reasons
            assert r.to_kg > r.from_kg
        if reps < 6 and hist:
            assert r.kind != "increase_load"


# ------------------------------------------------------------------ pista inmediata tras una serie
P_SET = Prescription(sets=3, reps_min=8, reps_max=10, rir_target=2)


def test_set_hint_sube_la_carga_al_llegar_al_tope_del_rango():
    r = evaluate_set(SetRecord(reps=10, weight_kg=40, rir=2), P_SET)
    assert r is not None and r.kind == "increase_load"
    assert r.from_kg == 40 and r.to_kg == 42.5            # +2,5 % redondeado al salto, mínimo un salto de carga
    assert r.target_reps == (8, 10) and "42.5" in r.message


def test_set_hint_tren_inferior_sube_mas_y_mancuernas_usan_su_salto():
    low = evaluate_set(SetRecord(reps=10, weight_kg=100, rir=2), P_SET, ExerciseContext(lower_body=True))
    assert low.to_kg == 105                                # 5 %
    dumb = evaluate_set(SetRecord(reps=10, weight_kg=20, rir=2), P_SET, ExerciseContext(load_step_kg=2.0))
    assert dumb.to_kg == 22                                # al menos un salto de 2 kg


def test_set_hint_no_se_da_si_no_llega_al_tope_ni_en_calentamiento_ni_sin_carga():
    assert evaluate_set(SetRecord(reps=9, weight_kg=40, rir=2), P_SET) is None
    assert evaluate_set(SetRecord(reps=10, weight_kg=40, rir=2, is_warmup=True), P_SET) is None
    assert evaluate_set(SetRecord(reps=10, weight_kg=0, rir=2), P_SET) is None
    assert evaluate_set(SetRecord(reps=15, weight_kg=0), P_SET, ExerciseContext(bodyweight=True)) is None


def test_set_hint_respeta_el_esfuerzo_real():
    # RIR 1 con objetivo 2: aún dentro del margen -> sugiere; RIR 0 (al fallo): consolidar antes de subir
    assert evaluate_set(SetRecord(reps=10, weight_kg=40, rir=1), P_SET) is not None
    assert evaluate_set(SetRecord(reps=10, weight_kg=40, rir=0), P_SET) is None
    # sin RIR registrado no se bloquea; el RPE se convierte (RPE 9 = RIR 1 sí; RPE 9,5 = RIR 0,5 y RPE 10 = RIR 0 no)
    assert evaluate_set(SetRecord(reps=10, weight_kg=40), P_SET) is not None
    assert evaluate_set(SetRecord(reps=10, weight_kg=40, rpe=9), P_SET) is not None
    assert evaluate_set(SetRecord(reps=10, weight_kg=40, rpe=9.5), P_SET) is None
    assert evaluate_set(SetRecord(reps=10, weight_kg=40, rpe=10), P_SET) is None


def test_set_hint_con_mas_repeticiones_que_el_tope_tambien_sugiere():
    assert evaluate_set(SetRecord(reps=12, weight_kg=40, rir=3), P_SET).to_kg == 42.5
