from datetime import date, timedelta

from trania_engines.analytics import (
    CheckIn,
    WeekLoad,
    adaptation,
    baseline_hrv,
    baseline_resting_hr,
    bmi,
    navy_body_fat,
    readiness,
    trend_per_week,
    waist_hip_ratio,
    weight_goal_feedback,
)

D0 = date(2026, 1, 5)


def test_bmi_and_ratios():
    assert bmi(180, 81) == 25.0
    assert bmi(None, 80) is None and bmi(170, 0) is None
    assert waist_hip_ratio(80, 100) == 0.8 and waist_hip_ratio(80, None) is None


def test_navy_body_fat_plausible_and_guards():
    m = navy_body_fat("male", 178, 90, 38)
    assert m is not None and 15 <= m <= 25
    f = navy_body_fat("female", 165, 75, 32, 98)
    assert f is not None and 18 <= f <= 35
    assert navy_body_fat("female", 165, 75, 32) is None  # falta cadera
    assert navy_body_fat("male", 178, 40, 45) is None  # cintura < cuello: incoherente
    assert navy_body_fat(None, 178, 90, 38) is None


def test_trend_needs_enough_points_and_span():
    pts = [(D0 + timedelta(days=i * 7), 80 - i * 0.5) for i in range(5)]
    t = trend_per_week(pts)
    assert t and abs(t.slope_per_week + 0.5) < 1e-6 and t.confidence == "medium"
    assert trend_per_week(pts[:2]) is None
    assert (
        trend_per_week(
            [(D0, 80), (D0 + timedelta(days=3), 79), (D0 + timedelta(days=6), 78)]
        )
        is None
    )  # span < 14


def test_goal_feedback_flags_too_fast_loss_and_missing_data():
    fast = trend_per_week(
        [(D0 + timedelta(days=i * 7), 90 - i * 1.5) for i in range(4)]
    )
    assert "muy rápido" in weight_goal_feedback("fat_loss", fast, 85)
    slow = trend_per_week(
        [(D0 + timedelta(days=i * 7), 90 - i * 0.5) for i in range(4)]
    )
    assert "gradual y sostenible" in weight_goal_feedback("fat_loss", slow, 88)
    assert "al menos 3 veces" in weight_goal_feedback("fat_loss", None, 88)
    up = trend_per_week([(D0 + timedelta(days=i * 7), 70 + i * 0.2) for i in range(4)])
    assert "compatible con ganar masa" in weight_goal_feedback("hypertrophy", up, 70.6)


def test_readiness_bands_and_factors():
    good = readiness(CheckIn(8, 5, 1, 1, 5))
    assert good.band == "good" and good.score >= 90 and not good.factors
    mid = readiness(CheckIn(7, 3, 3, 3, 3))
    assert mid.band == "moderate"
    low = readiness(CheckIn(4.5, 1, 5, 5, 1))
    assert low.band == "low" and len(low.factors) >= 4
    assert (
        "profesional sanitario" in low.advice
    )  # nunca consejo clínico: remite a un profesional
    assert 0 <= low.score <= 100


def test_resting_hr_penalty_needs_baseline():
    c = CheckIn(8, 4, 2, 2, 4, resting_hr=70)
    base = baseline_resting_hr([60, 61, 59, 60, 62])
    assert readiness(c, base).score < readiness(c, None).score
    assert baseline_resting_hr([60, 61]) is None


def wk(i, vol=5000, s=3, f=3.5):
    return WeekLoad(D0 + timedelta(weeks=i), s, vol, f)


def test_adaptation_insufficient_data():
    assert adaptation([wk(0), wk(1)], 3.0, 70).status == "insufficient_data"
    assert (
        adaptation([wk(0), wk(1), wk(2, s=0, vol=0)], 3.0, 70).status
        == "insufficient_data"
    )


def test_adaptation_adapting_plateau_and_fatigue():
    weeks = [wk(i) for i in range(4)]
    assert adaptation(weeks, 3.0, 70).status == "adapting"
    assert adaptation(weeks, 0.2, 70).status == "plateau"
    tired = [wk(0), wk(1), wk(2, f=2.0), wk(3, f=2.0)]
    r = adaptation(tired, -3.0, 40)
    assert r.status == "accumulating_fatigue" and any(
        "descarga" in s for s in r.suggestions
    )


def test_adaptation_deload_due_and_reset_by_deload_week():
    long = [wk(i) for i in range(7)]
    assert adaptation(long, 0.5, 70).status == "deload_due"
    with_deload = [wk(i) for i in range(4)] + [wk(4, vol=2500)] + [wk(5), wk(6)]
    assert adaptation(with_deload, 2.0, 70).status == "adapting"


def test_adaptation_volume_jump_warns():
    weeks = [wk(0), wk(1), wk(2), wk(3, vol=9000)]
    r = adaptation(weeks, 2.0, 70)
    assert any("30 %" in x for x in r.reasons)


def test_adaptation_never_claims_without_strength_data():
    assert (
        adaptation([wk(i) for i in range(4)], None, None).status == "insufficient_data"
    )


# ---------------------------------------------------------------- volumen efectivo
from trania_engines.analytics import (
    PerformedSet,
    effective_weekly_volume,
    planned_for_week,
    volume_vs_plan,
)


def _s(primary="chest", secondary=("triceps", "shoulders"), reps=8, rir=2, warm=False):
    return PerformedSet(primary, secondary, reps, rir, warm)


def test_effective_volume_counts_primary_and_half_secondary():
    vol = effective_weekly_volume([_s(), _s(), _s()])
    assert vol == {"chest": 3.0, "triceps": 1.5, "shoulders": 1.5}


def test_effective_volume_ignores_warmups_and_far_from_failure_sets():
    vol = effective_weekly_volume([_s(warm=True), _s(rir=6), _s(rir=4), _s(rir=None)])
    assert vol["chest"] == 2.0  # RIR 4 y sin RIR cuentan; calentamiento y RIR 6 no


def test_planned_for_week_scales_by_mesocycle_factor():
    assert planned_for_week({"chest": 10, "lats": 12}, 0.55) == {"chest": 5.5, "lats": 6.6}


def test_volume_vs_plan_bands():
    rows = {r.muscle: r for r in volume_vs_plan(
        {"chest": 10.0, "lats": 3.0, "quads": 5.0, "abs": 4.0, "biceps": 20.0},
        {"chest": 10.0, "lats": 10.0, "quads": 8.0, "biceps": 10.0})}
    assert rows["chest"].band == "on_target" and rows["chest"].ratio == 1.0
    assert rows["lats"].band == "low" and rows["quads"].band == "below" and rows["biceps"].band == "above"
    assert rows["abs"].band == "unplanned" and rows["abs"].ratio is None
    assert rows["glutes"].band == "none" and len(rows) >= 12


def test_volume_vs_plan_is_empty_safe():
    assert all(r.band == "none" for r in volume_vs_plan({}, {}))


def test_hrv_needs_baseline_and_only_penalises_drops():
    base = baseline_hrv([62, 60, 64, 61, 63, 200])  # un día raro no mueve la mediana
    assert base == 62.5
    assert baseline_hrv([60, 61, 62, 63]) is None and baseline_hrv([0, None, 60, 61, 62, 63]) is None
    ok = CheckIn(8, 4, 2, 2, 4)
    ref = readiness(ok, None, base).score
    assert readiness(CheckIn(8, 4, 2, 2, 4, hrv_ms=70), None, base).score == ref  # por encima: sin bonus
    assert readiness(CheckIn(8, 4, 2, 2, 4, hrv_ms=base * 0.88), None, base).score in (ref - 5, ref - 4)  # ±1 por redondeo
    low = readiness(CheckIn(8, 4, 2, 2, 4, hrv_ms=base * 0.7), None, base)
    assert low.score in (ref - 10, ref - 9) and any("HRV" in f for f in low.factors)
    assert readiness(CheckIn(8, 4, 2, 2, 4, hrv_ms=30), None, None).score == ref  # sin base no penaliza
