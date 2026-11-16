import pytest

from app.modules.portability.parser import CsvFormatError, normalize, parse_history_csv

HEVY = (
    'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe\n'
    '"Push","5 Mar 2026, 18:30","5 Mar 2026, 19:40","","Bench Press (Barbell)",,,0,warmup,40,10,,,\n'
    '"Push","5 Mar 2026, 18:30","5 Mar 2026, 19:40","","Bench Press (Barbell)",,,1,normal,80,8,,,8.5\n'
    '"Push","5 Mar 2026, 18:30","5 Mar 2026, 19:40","","Plank",,,0,normal,,0,,60,\n'
)
STRONG = (
    "Date;Workout Name;Duration;Exercise Name;Set Order;Weight;Reps;Distance;Seconds;Notes;Workout Notes;RPE\n"
    "2026-03-06 10:00:00;Legs;1h;Squat (Barbell);1;100,5;5;0;0;;;9\n"
)


def test_hevy_csv_maps_sets_warmups_rpe_and_skips_timed_sets():
    sets, errors = parse_history_csv(HEVY.encode())
    assert [(s.exercise, s.weight_kg, s.reps, s.is_warmup, s.rpe) for s in sets] == [
        ("Bench Press (Barbell)", 40.0, 10, True, None), ("Bench Press (Barbell)", 80.0, 8, False, 8.5)]
    assert sets[0].started_at.year == 2026 and sets[0].workout == "Push"
    assert len(errors) == 1 and errors[0].line == 4 and "tiempo" in errors[0].reason


def test_strong_csv_semicolon_decimal_comma_and_pounds():
    sets, errors = parse_history_csv(STRONG.encode())
    assert not errors and sets[0].weight_kg == 100.5 and sets[0].rpe == 9.0
    lb, _ = parse_history_csv(STRONG.encode(), unit="lb")
    assert lb[0].weight_kg == pytest.approx(45.59, abs=0.01)


def test_spanish_headers_and_row_errors():
    csv_es = "Fecha,Ejercicio,Peso,Repeticiones,RPE\n2026-03-01,Press banca,60,8,\nmala,Press banca,60,8,\n2026-03-01,,60,8,\n2026-03-01,X,2000,8,\n2026-03-01,X,50,abc,\n"
    sets, errors = parse_history_csv(csv_es.encode("utf-8-sig"))
    assert len(sets) == 1 and [e.line for e in errors] == [3, 4, 5, 6]


@pytest.mark.parametrize("data", [b"", b"a,b\n1,2\n", b"Fecha,Ejercicio,Peso\n2026-01-01,X,1\n", b"\xff\xfe\x00bad"])
def test_invalid_files_raise_format_error(data):
    with pytest.raises(CsvFormatError):
        parse_history_csv(data)


def test_limits_and_normalize():
    with pytest.raises(CsvFormatError):
        parse_history_csv(b"x" * (2 * 1024 * 1024 + 1))
    assert normalize("  Sentadilla   Búlgara! ") == "sentadilla bulgara"
