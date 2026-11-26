/** Edición de una sesión de la rutina: lógica pura compartida (misma en mobile/src/lib/planEdit.ts). */

export const MAX_EXERCISES = 14;
export const MAX_SETS = 10;
export const MAX_REPS = 100;

export interface SessionLike {
  id?: string;
  weekday?: number | null;
  name: string;
  exercises: { id?: string; exercise_id?: string; exercise_name: string; role: string; sets: number; reps_min: number; reps_max: number }[];
}
export interface CatalogLike { id: string; name: string; reps_min: number; reps_max: number }

/** Una línea del editor. Los números son texto para poder escribirlos (y dejarlos vacíos un momento). */
export interface EditLine {
  key: string;
  /** Ejercicio que ya estaba en la sesión (conserva su historial). Sin `id` = ejercicio nuevo. */
  id?: string;
  exercise_id?: string;
  name: string;
  role?: string;
  sets: string;
  reps_min: string;
  reps_max: string;
}

export function linesFrom(session: SessionLike): EditLine[] {
  return session.exercises.map((e, i) => ({
    key: e.id ?? `old-${i}`, id: e.id, exercise_id: e.exercise_id, name: e.exercise_name, role: e.role,
    sets: String(e.sets), reps_min: String(e.reps_min), reps_max: String(e.reps_max),
  }));
}

/** Añade un ejercicio del catálogo al final (3 series y su rango de repeticiones). No lo repite ni pasa del máximo. */
export function addLine(lines: EditLine[], ex: CatalogLike): EditLine[] {
  if (lines.length >= MAX_EXERCISES || lines.some((l) => l.exercise_id === ex.id)) return lines;
  return [...lines, { key: `new-${ex.id}`, exercise_id: ex.id, name: ex.name, sets: "3", reps_min: String(ex.reps_min), reps_max: String(ex.reps_max) }];
}

export const removeLine = (lines: EditLine[], key: string): EditLine[] => lines.filter((l) => l.key !== key);

export function moveLine(lines: EditLine[], key: string, dir: -1 | 1): EditLine[] {
  const i = lines.findIndex((l) => l.key === key);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= lines.length) return lines;
  const out = [...lines];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

const num = (s: string): number => (s.trim() === "" ? NaN : Number(s.replace(",", ".")));
const whole = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi;

/** Mensaje del primer problema, o null si se puede guardar. */
export function validateLines(lines: EditLine[]): string | null {
  if (lines.length === 0) return "Deja al menos un ejercicio en la sesión.";
  for (const l of lines) {
    if (!whole(num(l.sets), 1, MAX_SETS)) return `Las series de «${l.name}» deben ser entre 1 y ${MAX_SETS}.`;
    const lo = num(l.reps_min);
    const hi = num(l.reps_max);
    if (!whole(lo, 1, MAX_REPS) || !whole(hi, 1, MAX_REPS)) return `Las repeticiones de «${l.name}» deben ser entre 1 y ${MAX_REPS}.`;
    if (lo > hi) return `En «${l.name}» las repeticiones mínimas no pueden superar a las máximas.`;
  }
  return null;
}

/** Cuerpo de PUT /workout-plans/{id}/sessions/{session_id}. `weekday` undefined = no tocar el día; null = sin día fijo. */
export function buildEditBody(lines: EditLine[], weekday?: number | null) {
  return {
    ...(weekday === undefined ? {} : { weekday }),
    exercises: lines.map((l) => ({
      ...(l.id ? { id: l.id } : { exercise_id: l.exercise_id }),
      sets: Number(l.sets), reps_min: Number(l.reps_min), reps_max: Number(l.reps_max),
    })),
  };
}
