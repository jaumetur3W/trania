import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MyTraining } from "./Training";

// Entrenar tomaba SIEMPRE la primera sesión de la rutina; Inicio, en cambio, la que toca hoy según los días enlazados.
vi.mock("../auth", () => ({ useAuth: () => ({ me: { id: "u1", role: "MEMBER", account_type: "personal", gym_id: "g1", permissions: [] } }) }));

const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } }));
const ex = (n: string) => ({ id: `e-${n}`, exercise_id: n, exercise_name: `Press ${n}`, primary_muscle: "chest", position: 1, role: "main", sets: 3, reps_min: 8, reps_max: 10, rest_seconds: 90, rir_target: 2, justification: null });
const session = (id: string, day_index: number, name: string, weekday: number | null) =>
  ({ id, day_index, weekday, name, focus: [], est_minutes: 45, status: "planned", exercises: [ex(name)] });
// lunes, miércoles y viernes (0 = lunes)
const PLAN = {
  id: "w1", member_id: "m1", name: "Rutina de hipertrofia", goal: "hypertrophy", status: "active", generator_version: "rules-1.2", created_at: "2026-11-20T10:00:00Z",
  rationale: [], warnings: [], weekly_sets: {}, params: {},
  sessions: [session("s1", 1, "Lunes pecho", 0), session("s2", 2, "Miércoles espalda", 2), session("s3", 3, "Viernes pierna", 4)],
};
const PROFILE = { member_id: "m1", goal: "hypertrophy", experience_level: "beginner", days_per_week: 3, session_minutes: 60, equipment: [], limitations: [], limitations_note: null, height_cm: null, weight_kg: null, sports_history: null };

function mockApi(history: unknown[], starts: string[] = []) {
  vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
    const u = String(url).split("?")[0];
    if (init?.method === "POST" && u.endsWith("/me/workouts/start")) { starts.push(JSON.parse(String(init.body)).session_id); return json({ id: "log1" }, 201); }
    if (u.endsWith("/me/sport-profile")) return json(PROFILE);
    if (u.endsWith("/me/workouts/current")) return json(null);
    if (u.endsWith("/me/workouts")) return json(history);
    if (u.endsWith("/me/workout-plans")) return json([{ id: "w1", name: PLAN.name, goal: "hypertrophy", status: "active", created_at: PLAN.created_at }]);
    if (u.endsWith("/workout-plans/w1")) return json(PLAN);
    return json([]);
  });
  return starts;
}
const renderTraining = () => render(<MemoryRouter><MyTraining /></MemoryRouter>);

// viernes 27-nov-2026
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 10, 27, 10, 0) }); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("Entrenar: la sesión que toca hoy, no la primera de la rutina", () => {
  it("en viernes, arriba sale «Viernes pierna» (no «Lunes pecho», la primera) con su día, y es la que se empieza", async () => {
    const starts = mockApi([]);
    renderTraining();
    const top = (await screen.findByText("Viernes pierna", { selector: "h3" })).closest(".workout") as HTMLElement;
    expect(within(top).getByText("Hoy · Viernes")).toBeInTheDocument();
    expect(within(top).queryByText("Lunes pecho")).not.toBeInTheDocument();

    vi.useRealTimers();
    await userEvent.click(within(top).getByRole("button", { name: "Empezar sesión" }));
    await waitFor(() => expect(starts).toEqual(["s3"]));                          // empieza la de hoy, no la s1
  });

  it("en la lista, la de hoy lleva la insignia «Hoy toca» y las demás no", async () => {
    mockApi([]);
    renderTraining();
    await screen.findByText("Viernes pierna", { selector: "h3" });
    const cards = [...document.querySelectorAll("section.card")] as HTMLElement[];
    const byName = (n: string) => cards.find((c) => c.textContent?.includes(n) && c.textContent?.includes("Día "))!;
    expect(within(byName("Viernes pierna")).getByText("Hoy toca")).toBeInTheDocument();
    expect(within(byName("Lunes pecho")).queryByText("Hoy toca")).not.toBeInTheDocument();
    expect(within(byName("Miércoles espalda")).queryByText("Hoy toca")).not.toBeInTheDocument();
  });

  it("si hoy ya ha entrenado, arriba sale la siguiente sesión y lo dice", async () => {
    const at = new Date(2026, 10, 27, 8, 30).toISOString();
    mockApi([{ id: "w9", session_id: "s3", session_name: "Viernes pierna", status: "completed", started_at: at, finished_at: at, feeling: 4, working_sets: 9, volume_kg: 2000 }]);
    renderTraining();
    const top = (await screen.findByText("Lunes pecho", { selector: "h3" })).closest(".workout") as HTMLElement;   // el ciclo vuelve al lunes
    expect(within(top).getByText(/Hoy ya has entrenado/)).toBeInTheDocument();
    expect(within(top).getByText(/El próximo lunes|Lunes/)).toBeInTheDocument();
    expect(within(top).queryByText("Hoy")).not.toBeInTheDocument();
  });

  it("sin días enlazados (rutinas anteriores) rota por orden desde la última completada", async () => {
    const noDays = { ...PLAN, sessions: PLAN.sessions.map((s) => ({ ...s, weekday: null })) };
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const u = String(url).split("?")[0];
      if (u.endsWith("/me/sport-profile")) return json(PROFILE);
      if (u.endsWith("/me/workouts/current")) return json(null);
      if (u.endsWith("/me/workouts")) return json([{ id: "w8", session_id: "s1", session_name: "Lunes pecho", status: "completed", started_at: "2026-11-25T08:00:00Z", finished_at: "2026-11-25T09:00:00Z", feeling: 4, working_sets: 9, volume_kg: 1 }]);
      if (u.endsWith("/me/workout-plans")) return json([{ id: "w1", name: PLAN.name, goal: "hypertrophy", status: "active", created_at: PLAN.created_at }]);
      if (u.endsWith("/workout-plans/w1")) return json(noDays);
      return json([]);
    });
    renderTraining();
    const top = (await screen.findByText("Miércoles espalda", { selector: "h3" })).closest(".workout") as HTMLElement;   // tras la 1 toca la 2
    expect(within(top).getByText("Hoy")).toBeInTheDocument();
  });
});
