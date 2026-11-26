"""Los identificadores internos (lower_back, horizontal_push, slugs de ejercicio…) nunca deben verse en pantalla."""

import json
from importlib import resources

from trania_engines.catalog import (
    GOAL_LABELS,
    JOINT_LABELS,
    LEVEL_LABELS,
    MUSCLE_LABELS,
    PATTERN_LABELS,
    humanize,
    prettify,
)


def _catalog() -> list[dict]:
    return json.loads(resources.files("trania_engines").joinpath("data/exercises.json").read_text("utf-8"))["exercises"]


def test_every_identifier_in_the_catalog_has_a_spanish_label():
    for e in _catalog():
        assert e["primary"] in MUSCLE_LABELS, e["slug"]
        assert e["pattern"] in PATTERN_LABELS, e["slug"]
        for m in e.get("secondary", []):
            assert m in MUSCLE_LABELS, (e["slug"], m)
        for j in e.get("joint_stress", []):
            assert j in JOINT_LABELS, (e["slug"], j)


def test_prettify_replaces_muscles_joints_goals_levels_patterns_and_exercise_slugs():
    assert prettify("Volumen semanal de upper_back (9 series) por debajo del objetivo") == (
        "Volumen semanal de espalda alta (9 series) por debajo del objetivo"
    )
    assert prettify("Carga especialmente lower_back y knee") == "Carga especialmente zona lumbar y rodilla"
    assert prettify("Objetivo para hypertrophy/intermediate: 10-20") == "Objetivo para hipertrofia/intermedio: 10-20"
    assert prettify("Ejercicio principal de chest; patrón horizontal_push") == "Ejercicio principal de pecho; patrón empuje horizontal"
    slug = _catalog()[0]["slug"]
    assert prettify(f"Se reduce 1 serie en el accesorio ({slug})") == f"Se reduce 1 serie en el accesorio ({_catalog()[0]['name']})"


def test_prettify_leaves_clean_text_alone_and_never_cuts_words():
    clean = "Estructura semanal: torso/pierna, elegida para 4 día(s) y nivel de la sesión."
    assert prettify(clean) == clean
    assert prettify("") == ""
    assert prettify(None) == ""
    # «hip» no debe tocarse dentro de otra palabra o de un slug distinto
    assert prettify("whip, hippie, chip-hip-x") == "whip, hippie, chip-hip-x"


def test_every_goal_and_level_is_labelled():
    assert set(GOAL_LABELS) == {"hypertrophy", "strength", "fat_loss", "reconditioning", "maintenance"}
    assert set(LEVEL_LABELS) == {"beginner", "intermediate", "advanced"}
    assert humanize("lower_back") == "lower back"
