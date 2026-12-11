"""Ilustraciones e instrucciones en español de los ejercicios del catálogo (RepDB), servidas desde disco."""
import json

from sqlalchemy import select

from app import seed
from app.models import Exercise
from app.modules.training import exercises as exercises_module

REPDB = {"attribution": "Exercise data by RepDB (repdb.co)", "exercises": {
    "push-up": {"repdb_id": "push-up", "poses": ["start", "peak"], "instructions": ["Apoya las manos.", "Baja el pecho."], "tips": ["Cuerpo recto."]}}}


def _media(tmp_path):
    (tmp_path / "repdb_es.json").write_text(json.dumps(REPDB), "utf-8")
    (tmp_path / "push-up-peak.webp").write_bytes(b"RIFF....WEBPfake")
    return tmp_path


def test_seed_attaches_repdb_text_and_poses(db, monkeypatch, tmp_path):
    monkeypatch.setattr(seed, "MEDIA_DIR", _media(tmp_path))
    seed.seed_global_exercises(db)
    ex = db.scalar(select(Exercise).where(Exercise.slug == "push-up", Exercise.gym_id.is_(None)))
    assert ex.repdb_id == "push-up" and ex.image_poses == ["start", "peak"]
    assert ex.instructions == ["Apoya las manos.", "Baja el pecho."] and ex.tips == ["Cuerpo recto."]


def test_seed_without_generated_media_keeps_existing_data(db, monkeypatch, tmp_path):
    monkeypatch.setattr(seed, "MEDIA_DIR", _media(tmp_path))
    seed.seed_global_exercises(db)
    monkeypatch.setattr(seed, "MEDIA_DIR", tmp_path / "vacio")   # p. ej. un despliegue sin los recursos
    seed.seed_global_exercises(db)
    ex = db.scalar(select(Exercise).where(Exercise.slug == "push-up", Exercise.gym_id.is_(None)))
    assert ex.repdb_id == "push-up" and ex.instructions


def test_api_exposes_media_fields(client, world, db, monkeypatch, tmp_path):
    monkeypatch.setattr(seed, "MEDIA_DIR", _media(tmp_path))
    seed.seed_global_exercises(db)
    rows = client.get("/exercises?q=flexiones&limit=50", headers=world.h["member"]).json()
    pushup = next(e for e in rows if e["slug"] == "push-up")
    assert pushup["repdb_id"] == "push-up" and pushup["image_poses"] == ["start", "peak"]
    assert pushup["instructions"][0] == "Apoya las manos." and pushup["tips"] == ["Cuerpo recto."]


def test_media_endpoint_serves_webp_publicly_and_blocks_traversal(client, monkeypatch, tmp_path):
    monkeypatch.setattr(exercises_module, "MEDIA_DIR", _media(tmp_path))
    r = client.get("/exercise-media/push-up-peak.webp")   # sin sesión: es un recurso estático
    assert r.status_code == 200 and r.headers["content-type"] == "image/webp"
    assert "immutable" in r.headers["cache-control"]
    assert client.get("/exercise-media/no-existe.webp").status_code == 404
    assert client.get("/exercise-media/repdb_es.json").status_code == 404           # solo .webp
    assert client.get("/exercise-media/..%2Fmain.py").status_code == 404
    assert client.get("/exercise-media/PUSH-UP-peak.webp").status_code == 404
