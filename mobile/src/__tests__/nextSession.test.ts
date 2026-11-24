import { pickNextSession } from "../lib/nextSession";
import type { PlanSession, WorkoutLogSummary, WorkoutPlan } from "../api";

const S = (n: number): PlanSession => ({ id: `s${n}`, day_index: n, name: `Día ${n}`, est_minutes: 50, exercises: [] });
const plan = { id: "p", name: "Plan", goal: "hypertrophy", status: "active", created_at: "", rationale: [], warnings: [], weekly_sets: {}, sessions: [S(3), S(1), S(2)] } as WorkoutPlan;
const NOW = new Date(2026, 10, 24, 18, 0);
const log = (session_id: string | null, finished: Date | null, status = "completed"): WorkoutLogSummary => ({
  id: Math.random().toString(), session_id, session_name: "x", status, started_at: "", finished_at: finished ? finished.toISOString() : null,
  feeling: null, working_sets: 0, volume_kg: 0,
});

describe("pickNextSession", () => {
  it("sin plan o sin sesiones no hay nada que mostrar", () => {
    expect(pickNextSession(null, [], NOW)).toBeNull();
    expect(pickNextSession({ ...plan, sessions: [] }, [], NOW)).toBeNull();
  });
  it("sin entrenos previos toca la primera (aunque lleguen desordenadas)", () => {
    expect(pickNextSession(plan, [], NOW)).toMatchObject({ session: { id: "s1" }, trainedToday: false });
  });
  it("tras completar la 1 (ayer) toca la 2, y hoy aún no has entrenado", () => {
    const r = pickNextSession(plan, [log("s1", new Date(2026, 10, 23, 19))], NOW);
    expect(r).toMatchObject({ session: { id: "s2" }, trainedToday: false });
  });
  it("si ya has entrenado hoy la sesión 1, sale la 2 marcada como «siguiente»", () => {
    const r = pickNextSession(plan, [log("s1", new Date(2026, 10, 24, 9))], NOW);
    expect(r).toMatchObject({ session: { id: "s2" }, trainedToday: true });
  });
  it("tras la última vuelve a la primera (ciclo)", () => {
    expect(pickNextSession(plan, [log("s3", new Date(2026, 10, 22, 9))], NOW)?.session.id).toBe("s1");
  });
  it("usa la más reciente, no la de mayor número", () => {
    const h = [log("s3", new Date(2026, 10, 20, 9)), log("s1", new Date(2026, 10, 22, 9))];
    expect(pickNextSession(plan, h, NOW)?.session.id).toBe("s2");
  });
  it("abandonados o en curso no cuentan; un entreno libre cuenta para 'hoy' pero no mueve el ciclo", () => {
    const h = [log("s1", null, "in_progress"), log("s2", new Date(2026, 10, 22, 9), "abandoned"), log(null, new Date(2026, 10, 24, 8))];
    expect(pickNextSession(plan, h, NOW)).toMatchObject({ session: { id: "s1" }, trainedToday: true });
  });
  it("entrenos de un plan anterior no mueven el ciclo del actual", () => {
    expect(pickNextSession(plan, [log("otro-plan", new Date(2026, 10, 23, 9))], NOW)?.session.id).toBe("s1");
  });
});
