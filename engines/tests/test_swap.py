from trania_engines.catalog import ExerciseSpec
from trania_engines.swap import missing_equipment, rank_swap_options


def ex(i, name, primary="chest", pattern="horizontal_push", equipment=("barbell", "bench"), type_="compound",
       difficulty=2, joints=()):
    return ExerciseSpec(id=i, name=name, primary=primary, secondary=(), pattern=pattern, type=type_,
                        equipment=tuple(equipment), difficulty=difficulty, joint_stress=tuple(joints))


BENCH = ex("bench", "Press banca")
DB_PRESS = ex("db", "Press mancuernas", equipment=("dumbbell", "bench"))
MACHINE = ex("mach", "Press en máquina", equipment=("machine",), difficulty=1)
CABLE_FLY = ex("fly", "Aperturas polea", pattern="fly", equipment=("cable",), type_="isolation")
SQUAT = ex("sq", "Sentadilla", primary="quads", pattern="squat", equipment=("barbell", "rack"))
ALL = [BENCH, DB_PRESS, MACHINE, CABLE_FLY, SQUAT]


def test_missing_equipment_ignores_bodyweight():
    assert missing_equipment(BENCH, {"barbell"}) == ("bench",)
    assert missing_equipment(ex("p", "Flexión", equipment=("bodyweight",)), set()) == ()


def test_same_pattern_and_muscle_ranks_first_and_unrelated_is_excluded():
    r = rank_swap_options(BENCH, ALL, {"barbell", "bench", "dumbbell", "machine", "cable", "rack"})
    ids = [o.exercise_id for o in r.options]
    assert r.current_available and ids[0] in {"db", "mach"} and "sq" not in ids and "bench" not in ids
    assert ids.index("db") < ids.index("fly")  # patrón+músculo antes que solo músculo
    assert all(o.reasons for o in r.options)


def test_broken_machine_suggests_free_weights_then_operational_machines():
    machine_press = ex("cur", "Press pecho máquina", equipment=("machine",), difficulty=1)
    # la máquina NO está operativa: falta "machine"
    r = rank_swap_options(machine_press, [BENCH, DB_PRESS, MACHINE], {"barbell", "bench", "dumbbell"})
    assert not r.current_available and r.missing_equipment == ("machine",)
    ids = [o.exercise_id for o in r.options]
    assert "mach" not in ids  # su material tampoco está operativo
    assert set(ids) == {"bench", "db"} and all(o.free_weight for o in r.options)
    assert any("no depende de la máquina" in x for o in r.options for x in o.reasons)


def test_excludes_limitations_difficulty_and_explicit_ids():
    risky = ex("risky", "Press con hombro", equipment=("dumbbell",), joints=("shoulder",))
    r = rank_swap_options(BENCH, [risky, DB_PRESS, MACHINE], {"dumbbell", "bench", "machine"}, limitations=["shoulder"])
    assert {o.exercise_id for o in r.options} == {"db", "mach"}
    r = rank_swap_options(BENCH, [DB_PRESS, ex("hard", "Difícil", equipment=("dumbbell",), difficulty=3)],
                          {"dumbbell", "bench"}, max_difficulty=2, exclude_ids=["db"])
    assert r.options == ()


def test_deterministic_and_limit():
    many = [ex(f"e{i}", f"Ej {i:02d}", equipment=("dumbbell",)) for i in range(20)]
    a = rank_swap_options(BENCH, many, {"dumbbell", "barbell", "bench"}, limit=5)
    b = rank_swap_options(BENCH, list(reversed(many)), {"dumbbell", "barbell", "bench"}, limit=5)
    assert len(a.options) == 5 and [o.exercise_id for o in a.options] == [o.exercise_id for o in b.options]
