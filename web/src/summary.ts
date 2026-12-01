/** Resumen de una sesión terminada, calculado a partir de sus series. Misma lógica en mobile/src/lib/summary.ts (mantener las dos iguales). */

export interface SetLike { weight_kg: number; reps: number; is_warmup: boolean }
export interface ExLike {
  id: string; exercise_name: string; primary_muscle: string; target_sets: number; sets: SetLike[];
  last_session?: { sets: { reps: number; weight_kg: number }[] } | null;
}
export interface LogLike { started_at: string; finished_at: string | null; feeling: number | null; new_records: string[]; exercises: ExLike[] }

export interface ExerciseSummary {
  id: string; name: string; muscle: string;
  done: number; target: number; reps: number; volume: number;
  /** La serie más pesada (a igualdad de peso, la de más repeticiones). */
  top: { weight_kg: number; reps: number } | null;
  /** Diferencia de la serie más pesada con la de la última vez (null si no hay referencia). */
  deltaKg: number | null;
  complete: boolean;
}
export interface SessionSummary {
  seconds: number | null; sets: number; reps: number; volume: number;
  exercisesDone: number; exercisesTotal: number;
  /** Series de trabajo hechas sobre las previstas, 0–100. */
  completion: number;
  exercises: ExerciseSummary[];
  /** Ejercicios del plan sin ninguna serie registrada. */
  skipped: string[];
}

export const FEELING = ["Fatal", "Mal", "Normal", "Bien", "Genial"];

const round1 = (n: number) => Math.round(n * 10) / 10;

export function summarize(log: LogLike, now: number = Date.now()): SessionSummary {
  const start = new Date(log.started_at).getTime();
  const end = log.finished_at ? new Date(log.finished_at).getTime() : now;
  const seconds = Number.isFinite(start) && Number.isFinite(end) ? Math.max(0, Math.round((end - start) / 1000)) : null;

  const exercises: ExerciseSummary[] = [];
  const skipped: string[] = [];
  let sets = 0, reps = 0, volume = 0, target = 0;
  for (const e of log.exercises) {
    const work = e.sets.filter((s) => !s.is_warmup);
    target += e.target_sets;
    if (work.length === 0) { skipped.push(e.exercise_name); continue; }
    const exReps = work.reduce((a, s) => a + s.reps, 0);
    const exVolume = work.reduce((a, s) => a + s.weight_kg * s.reps, 0);
    const top = work.reduce((best, s) => (s.weight_kg > best.weight_kg || (s.weight_kg === best.weight_kg && s.reps > best.reps) ? s : best), work[0]);
    const prev = e.last_session?.sets.length ? Math.max(...e.last_session.sets.map((s) => s.weight_kg)) : null;
    sets += work.length; reps += exReps; volume += exVolume;
    exercises.push({
      id: e.id, name: e.exercise_name, muscle: e.primary_muscle, done: work.length, target: e.target_sets, reps: exReps, volume: Math.round(exVolume),
      top: { weight_kg: top.weight_kg, reps: top.reps }, deltaKg: prev === null ? null : round1(top.weight_kg - prev), complete: work.length >= e.target_sets,
    });
  }
  const counted = log.exercises.reduce((a, e) => a + Math.min(e.target_sets, e.sets.filter((s) => !s.is_warmup).length), 0);
  return {
    seconds, sets, reps, volume: Math.round(volume),
    exercisesDone: exercises.length, exercisesTotal: log.exercises.length,
    completion: target > 0 ? Math.round((counted / target) * 100) : 0,
    exercises, skipped,
  };
}

/** «42 min», «1 h 05 min» o «35 s». */
export function durationLabel(seconds: number | null): string {
  if (seconds === null) return "—";
  if (seconds < 60) return `${seconds} s`;
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}
