/** Qué sesión mostrar en Inicio: la de hoy o la siguiente. Misma lógica que web/src/schedule.ts (mantener las dos iguales). */

export const WEEKDAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"] as const;

export interface ScheduledSession { name: string; day_index: number; weekday?: number | null }
export interface DoneWorkout { status: string; session_name: string; started_at: string; finished_at: string | null }

export interface HomePick<S> {
  /** "today": hoy no ha entrenado y toca `session`. "next": ya ha entrenado hoy (o hoy no toca nada) y la siguiente es `session`. */
  mode: "today" | "next";
  session: S;
  /** Días hasta la sesión (0 = hoy, 1 = mañana…); null si la rutina no tiene días de la semana enlazados. */
  daysAway: number | null;
  /** Hoy no hay ninguna sesión programada (día de descanso). */
  restDay: boolean;
  trainedToday: boolean;
}

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
/** 0 = lunes … 6 = domingo (JavaScript cuenta desde el domingo). */
export const weekdayIndex = (d: Date) => (d.getDay() + 6) % 7;

export function whenLabel(daysAway: number | null, weekday: number | null | undefined): string {
  if (weekday == null || daysAway == null) return "";
  if (daysAway === 0) return "Hoy";
  if (daysAway === 1) return "Mañana";
  return `El ${WEEKDAYS[weekday].toLowerCase()}`;
}

export function pickHomeSession<S extends ScheduledSession>(sessions: S[], history: DoneWorkout[], now: Date = new Date()): HomePick<S> | null {
  const list = [...sessions].sort((a, b) => a.day_index - b.day_index);
  if (!list.length) return null;
  const done = history.filter((w) => w.status === "completed");
  const stamp = (w: DoneWorkout) => new Date(w.finished_at ?? w.started_at);
  const trainedToday = done.some((w) => sameDay(stamp(w), now));

  const scheduled = list.filter((s) => s.weekday != null);
  if (scheduled.length) {
    const today = weekdayIndex(now);
    const dist = (s: S) => (((s.weekday as number) - today) + 7) % 7;   // 0 = hoy
    const todays = scheduled.find((s) => dist(s) === 0);
    if (todays && !trainedToday) return { mode: "today", session: todays, daysAway: 0, restDay: false, trainedToday };
    const upcoming = scheduled.filter((s) => dist(s) > 0).sort((a, b) => dist(a) - dist(b))[0];
    const next = upcoming ?? (todays as S);                              // solo hay la de hoy: la próxima es dentro de una semana
    return { mode: "next", session: next, daysAway: upcoming ? dist(upcoming) : 7, restDay: !todays, trainedToday };
  }

  // Sin días enlazados (rutinas anteriores): se rota por orden a partir de la última sesión completada.
  const last = [...done].sort((a, b) => stamp(b).getTime() - stamp(a).getTime())[0];
  const idx = last ? list.findIndex((s) => s.name === last.session_name) : -1;
  return { mode: trainedToday ? "next" : "today", session: list[(idx + 1) % list.length], daysAway: null, restDay: false, trainedToday };
}

/** Cuerpo de PUT /workout-plans/{id}/schedule al poner `weekday` a la sesión `id` (null = sin día fijo).
 *  Si ese día ya lo tenía otra sesión, se intercambian: no puede haber dos el mismo día. */
export function reassignWeekday(sessions: { id?: string; weekday?: number | null }[], id: string | undefined, weekday: number | null) {
  const previous = sessions.find((s) => s.id === id)?.weekday ?? null;
  return sessions.map((s) => ({
    id: s.id as string,
    weekday: s.id === id ? weekday : weekday !== null && s.weekday === weekday ? previous : s.weekday ?? null,
  }));
}

/** Texto de la insignia de la tarjeta de Inicio: «Hoy · Miércoles», «Mañana · Jueves», «El viernes»… ("" si no hay día enlazado). */
export function pickBadge<S extends ScheduledSession>(p: HomePick<S>): string {
  const wd = p.session.weekday;
  if (wd == null) return "";
  const day = WEEKDAYS[wd];
  if (p.daysAway === 0) return `Hoy · ${day}`;
  if (p.daysAway === 1) return `Mañana · ${day}`;
  return p.daysAway === 7 ? `El próximo ${day.toLowerCase()}` : `El ${day.toLowerCase()}`;
}
