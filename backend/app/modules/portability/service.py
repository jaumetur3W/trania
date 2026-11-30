import csv
import hashlib
import io
import json
import uuid
from collections import defaultdict
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from trania_engines import progression as pg

from app.models import Exercise, ExerciseLog, Member, PersonalRecord, SetLog, WorkoutLog
from app.modules.portability.aliases import ALIASES
from app.modules.portability.parser import ParsedSet, normalize, parse_history_csv
from app.modules.training.service import visible_exercises

ERROR_SAMPLE = 50


class UnmatchedExercise(BaseModel):
    name: str
    sets: int


class ImportErrorOut(BaseModel):
    line: int
    reason: str


class ImportResult(BaseModel):
    workouts_imported: int
    workouts_already_imported: int
    sets_imported: int
    sets_rejected: int
    personal_records_created: int
    unmatched_exercises: list[UnmatchedExercise]
    errors: list[ImportErrorOut]  # primeras 50 filas con problemas


def _lookup(exercises: list[Exercise]) -> dict[str, Exercise]:
    """Nombre/slug/alias normalizado -> ejercicio. Los propios del gimnasio ganan a los globales en caso de choque."""
    table: dict[str, Exercise] = {}
    for e in sorted(exercises, key=lambda x: x.gym_id is not None):  # globales primero, propios después (pisan)
        names = {e.name, e.slug.replace("-", " ")} | (set(ALIASES.get(e.slug, ())) if e.gym_id is None else set())
        for n in names:
            table[normalize(n)] = e
    return table


def _key(member_id: uuid.UUID, started: datetime, workout: str) -> str:
    return hashlib.sha1(f"{member_id}|{started.isoformat()}|{workout}".encode()).hexdigest()


def import_history(db: Session, member: Member, data: bytes, unit: str, exercise_map: dict[str, str] | None) -> ImportResult:
    sets, row_errors = parse_history_csv(data, unit)

    # Solo catálogo global, propio del gimnasio y los que creó el socio (aislamiento multi-tenant)
    visible = list(db.scalars(visible_exercises(member.gym_id, member.id)))
    by_id = {str(e.id): e for e in visible}
    table = _lookup(visible)
    forced: dict[str, Exercise] = {}
    for csv_name, ex_id in (exercise_map or {}).items():
        if ex_id not in by_id:
            raise HTTPException(422, f"exercise_map: el ejercicio «{ex_id}» no existe en tu catálogo")
        forced[normalize(csv_name)] = by_id[ex_id]

    unmatched: dict[str, int] = defaultdict(int)
    groups: dict[tuple[datetime, str], list[tuple[ParsedSet, Exercise]]] = defaultdict(list)
    for s in sets:
        ex = forced.get(normalize(s.exercise)) or table.get(normalize(s.exercise))
        if ex is None:
            unmatched[s.exercise] += 1
            continue
        groups[(s.started_at, s.workout)].append((s, ex))

    keys = {g: _key(member.id, g[0], g[1]) for g in groups}
    existing = set(db.scalars(select(WorkoutLog.external_key).where(
        WorkoutLog.member_id == member.id, WorkoutLog.gym_id == member.gym_id, WorkoutLog.external_key.in_(list(keys.values())))))

    best: dict[tuple[uuid.UUID, str], float] = {}
    touched = {ex.id for rows in groups.values() for _, ex in rows}
    if touched:
        for ex_id, kind, value in db.execute(
                select(PersonalRecord.exercise_id, PersonalRecord.kind, func.max(PersonalRecord.value))
                .where(PersonalRecord.member_id == member.id, PersonalRecord.exercise_id.in_(touched))
                .group_by(PersonalRecord.exercise_id, PersonalRecord.kind)):
            best[(ex_id, kind)] = float(value)

    imported = skipped = n_sets = n_prs = 0
    for group in sorted(groups, key=lambda g: g[0]):  # cronológico: las marcas reflejan la progresión real
        if keys[group] in existing:
            skipped += 1
            continue
        started = group[0].replace(tzinfo=UTC)
        log = WorkoutLog(gym_id=member.gym_id, member_id=member.id, plan_id=None, session_id=None, session_name=group[1][:80],
                         status="completed", started_at=started, finished_at=started, source="import", external_key=keys[group])
        db.add(log)
        db.flush()
        per_ex: dict[uuid.UUID, list[ParsedSet]] = {}
        ex_of: dict[uuid.UUID, Exercise] = {}
        for s, ex in groups[group]:
            per_ex.setdefault(ex.id, []).append(s)
            ex_of[ex.id] = ex
        new_sets: list[tuple[SetLog, Exercise]] = []
        for pos, (ex_id, rows) in enumerate(per_ex.items(), start=1):
            ex = ex_of[ex_id]
            work = [r for r in rows if not r.is_warmup] or rows
            el = ExerciseLog(gym_id=member.gym_id, workout_log_id=log.id, exercise_id=ex.id, position=pos,
                             target_sets=len(work), reps_min=min(r.reps for r in work), reps_max=max(r.reps for r in work),
                             rest_seconds=ex.rest_seconds, rir_target=ex.rir_recommended)
            db.add(el)
            db.flush()
            for n, r in enumerate(sorted(rows, key=lambda r: r.set_order), start=1):
                rir = None if r.rpe is None else max(0, min(10, round(10 - r.rpe)))
                sl = SetLog(gym_id=member.gym_id, exercise_log_id=el.id, set_number=n, reps=r.reps, weight_kg=r.weight_kg,
                            rir=rir, rpe=r.rpe, is_warmup=r.is_warmup, completed_at=started + timedelta(seconds=len(new_sets)))
                db.add(sl)
                new_sets.append((sl, ex))
        db.flush()
        for sl, ex in new_sets:
            if sl.is_warmup:
                continue
            for kind, value in pg.set_records(float(sl.weight_kg), sl.reps).items():
                if value > best.get((ex.id, kind), 0.0):
                    best[(ex.id, kind)] = value
                    db.add(PersonalRecord(gym_id=member.gym_id, member_id=member.id, exercise_id=ex.id, kind=kind, value=value,
                                          reps=sl.reps, weight_kg=sl.weight_kg, set_id=sl.id, achieved_at=sl.completed_at))
                    n_prs += 1
        imported += 1
        n_sets += len(new_sets)

    return ImportResult(
        workouts_imported=imported, workouts_already_imported=skipped, sets_imported=n_sets,
        sets_rejected=len(row_errors) + sum(unmatched.values()), personal_records_created=n_prs,
        unmatched_exercises=[UnmatchedExercise(name=n, sets=c) for n, c in sorted(unmatched.items(), key=lambda kv: -kv[1])],
        errors=[ImportErrorOut(line=e.line, reason=e.reason) for e in row_errors[:ERROR_SAMPLE]])


# ------------------------------------------------------------------ exportación (RGPD art. 20)
def _safe(text: str) -> str:
    """Neutraliza la inyección de fórmulas al abrir el CSV en una hoja de cálculo."""
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


def _history(db: Session, member: Member) -> list[dict]:
    logs = list(db.scalars(select(WorkoutLog).where(WorkoutLog.member_id == member.id, WorkoutLog.gym_id == member.gym_id,
                                                    WorkoutLog.status != "abandoned").order_by(WorkoutLog.started_at)))
    out = []
    for log in logs:
        exercises = []
        for el in db.scalars(select(ExerciseLog).where(ExerciseLog.workout_log_id == log.id).order_by(ExerciseLog.position)):
            ex = db.get(Exercise, el.exercise_id)
            ex_sets = list(db.scalars(select(SetLog).where(SetLog.exercise_log_id == el.id).order_by(SetLog.set_number)))
            if not ex_sets:
                continue
            exercises.append({"exercise": ex.name, "slug": ex.slug, "sets": [
                {"set": s.set_number, "type": "warmup" if s.is_warmup else "normal", "weight_kg": float(s.weight_kg),
                 "reps": s.reps, "rpe": None if s.rpe is None else float(s.rpe), "rir": s.rir} for s in ex_sets]})
        out.append({"id": str(log.id), "title": log.session_name, "source": log.source, "status": log.status,
                    "started_at": log.started_at.isoformat(), "finished_at": log.finished_at.isoformat() if log.finished_at else None,
                    "feeling": log.feeling, "notes": log.notes, "exercises": exercises})
    return out


def export_json(db: Session, member: Member) -> str:
    records = [{"exercise": db.get(Exercise, r.exercise_id).name, "kind": r.kind, "value": float(r.value), "reps": r.reps,
                "weight_kg": float(r.weight_kg), "achieved_at": r.achieved_at.isoformat()}
               for r in db.scalars(select(PersonalRecord).where(PersonalRecord.member_id == member.id,
                                                                PersonalRecord.gym_id == member.gym_id).order_by(PersonalRecord.achieved_at))]
    return json.dumps({
        "export_metadata": {"exported_at": datetime.now(UTC).isoformat(), "format_version": "trania-history-1.0",
                            "legal_basis": "RGPD Artículo 20 (Derecho a la portabilidad)"},
        "workouts": _history(db, member), "personal_records": records}, ensure_ascii=False, indent=2)


def export_csv(db: Session, member: Member) -> str:
    """CSV con las columnas de Hevy: se puede reimportar en TranIA o en otras apps."""
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["title", "start_time", "end_time", "exercise_title", "set_index", "set_type", "weight_kg", "reps", "rpe"])
    for wk in _history(db, member):
        start = datetime.fromisoformat(wk["started_at"]).strftime("%Y-%m-%d %H:%M:%S")
        end = datetime.fromisoformat(wk["finished_at"]).strftime("%Y-%m-%d %H:%M:%S") if wk["finished_at"] else ""
        for ex in wk["exercises"]:
            for s in ex["sets"]:
                w.writerow([_safe(wk["title"]), start, end, _safe(ex["exercise"]), s["set"] - 1, s["type"], s["weight_kg"],
                            s["reps"], "" if s["rpe"] is None else s["rpe"]])
    return buf.getvalue()
