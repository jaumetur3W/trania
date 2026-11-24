import type { PlanSession, WorkoutLogSummary, WorkoutPlan } from "../api";

export interface NextSession {
  session: PlanSession;
  /** Ya has entrenado hoy: la sesión devuelta es la SIGUIENTE, no la de hoy. */
  trainedToday: boolean;
}

const sameLocalDay = (iso: string, now: Date) => {
  const d = new Date(iso);
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
};

/**
 * Qué toca entrenar: la sesión que sigue a la última que completaste del plan activo (en ciclo: tras la última, vuelve a
 * la primera). Sin ninguna completada, la primera. Un entreno libre cuenta para «ya has entrenado hoy», pero no mueve el ciclo.
 */
export function pickNextSession(plan: WorkoutPlan | null | undefined, history: WorkoutLogSummary[], now = new Date()): NextSession | null {
  const sessions = [...(plan?.sessions ?? [])].sort((a, b) => a.day_index - b.day_index);
  if (sessions.length === 0) return null;
  const done = history.filter((h) => h.status === "completed" && h.finished_at);
  const trainedToday = done.some((h) => sameLocalDay(h.finished_at as string, now));
  const lastPlanned = done
    .filter((h) => h.session_id && sessions.some((s) => s.id === h.session_id))
    .sort((a, b) => +new Date(b.finished_at as string) - +new Date(a.finished_at as string))[0];
  const idx = lastPlanned ? sessions.findIndex((s) => s.id === lastPlanned.session_id) : -1;
  return { session: sessions[(idx + 1) % sessions.length]!, trainedToday };
}
