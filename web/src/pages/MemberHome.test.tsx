import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkoutPlan } from "../api";
import { MemberHome } from "./MemberViews";
import { PlanView } from "./Training";

vi.mock("../auth", () => ({
  useAuth: () => ({ me: { id: "u1", first_name: "Lucía", last_name: "F", role: "MEMBER", account_type: "personal", permissions: [], gym_id: "g1" }, refreshMe: async () => {} }),
}));

const ex = (name: string) => ({
  id: `e-${name}`, exercise_id: name, exercise_name: name, primary_muscle: "chest", position: 1, role: "main",
  sets: 3, reps_min: 8, reps_max: 10, rest_seconds: 90, rir_target: 2, justification: null,
});
const session = (id: string, day_index: number, name: string, weekday: number | null) => ({
  id, day_index, weekday, name, focus: [], est_minutes: 45, status: "planned", exercises: [ex(`Press ${name}`)],
});
// lunes, miércoles y viernes
const PLAN = {
  id: "p1", member_id: "m1", name: "Rutina de hipertrofia", goal: "hypertrophy", status: "active", generator_version: "rules-1.0",
  created_at: "2026-11-20T10:00:00Z", rationale: [], warnings: [], weekly_sets: {}, params: {},
  sessions: [session("s1", 1, "Cuerpo A", 0), session("s2", 2, "Cuerpo B", 2), session("s3", 3, "Cuerpo C", 4)],
} as unknown as WorkoutPlan;

const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } }));

function mockApi(history: unknown[]) {
  vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
    const u = String(url).split("?")[0];
    if (u.endsWith("/me/workouts/current")) return json(null);
    if (u.endsWith("/me/workout-plans")) return json([{ id: "p1", member_id: "m1", name: PLAN.name, goal: "hypertrophy", status: "active", generator_version: "rules-1.0", created_at: PLAN.created_at }]);
    // El backend real NO tiene GET /me/workout-plans/{id} (404): el detalle del plan es /workout-plans/{id}
    if (/\/me\/workout-plans\/p1$/.test(u)) return json({ detail: "Not Found" }, 404);
    if (/\/workout-plans\/p1$/.test(u)) return json(PLAN);
    if (u.endsWith("/me/workouts")) return json(history);
    return json([]);
  });
}

// 25-nov-2026 = miércoles; solo se simula la fecha para no romper los temporizadores de las pruebas
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 10, 25, 10, 0) }); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const renderHome = () => render(<MemoryRouter><MemberHome /></MemoryRouter>);

describe("Inicio del socio: sesión de hoy / siguiente", () => {
  it("si hoy no ha entrenado y toca sesión, muestra «Tu entrenamiento de hoy»", async () => {
    mockApi([]);
    renderHome();
    expect(await screen.findByText("Tu entrenamiento de hoy")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Cuerpo B" })).toBeInTheDocument();
    expect(screen.getByText(/Hoy · Miércoles/)).toBeInTheDocument();
    expect(screen.queryByText("Tu siguiente sesión")).not.toBeInTheDocument();
  });

  it("si hoy ya ha registrado un entrenamiento, muestra «Tu siguiente sesión»", async () => {
    const at = new Date(2026, 10, 25, 8, 30).toISOString();
    mockApi([{ id: "w1", session_name: "Cuerpo B", status: "completed", started_at: at, finished_at: at, feeling: 4, working_sets: 12, volume_kg: 3000 }]);
    renderHome();
    expect(await screen.findByText("Tu siguiente sesión")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Cuerpo C" })).toBeInTheDocument();
    expect(screen.getByText("El viernes")).toBeInTheDocument();
    expect(screen.getByText(/Hoy ya has entrenado/)).toBeInTheDocument();
    expect(screen.queryByText("Tu entrenamiento de hoy")).not.toBeInTheDocument();
  });
});

describe("Rutina: enlazar sesiones con días de la semana", () => {
  it("al elegir un día ya ocupado, las dos sesiones se intercambian", async () => {
    vi.useRealTimers();
    const puts: { url: string; body: any }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      if (init?.method === "PUT") puts.push({ url: String(url), body: JSON.parse(String(init.body)) });
      return json(PLAN);
    });
    const changed = vi.fn();
    render(<MemoryRouter><PlanView plan={PLAN} onScheduleChanged={changed} /></MemoryRouter>);

    // «Cuerpo A» (lunes) pasa al miércoles, que tenía «Cuerpo B»: este se queda con el lunes
    await userEvent.selectOptions(screen.getByLabelText("Día de la semana de Cuerpo A"), "2");
    await waitFor(() => expect(changed).toHaveBeenCalled());
    expect(puts[0].url).toContain("/workout-plans/p1/schedule");
    expect(puts[0].body.sessions).toEqual([
      { id: "s1", weekday: 2 }, { id: "s2", weekday: 0 }, { id: "s3", weekday: 4 },
    ]);
  });

  it("permite quitar el día fijo de una sesión", async () => {
    vi.useRealTimers();
    const puts: any[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((_u, init) => { if (init?.method === "PUT") puts.push(JSON.parse(String(init.body))); return json(PLAN); });
    render(<MemoryRouter><PlanView plan={PLAN} onScheduleChanged={() => {}} /></MemoryRouter>);
    await userEvent.selectOptions(screen.getByLabelText("Día de la semana de Cuerpo C"), "");
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].sessions.find((s: any) => s.id === "s3").weekday).toBeNull();
  });
});
