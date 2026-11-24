import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemberHome } from "./MemberViews";

vi.mock("../auth", () => ({
  useAuth: () => ({
    me: { id: "u1", email: "yo@trania.app", first_name: "Ana", last_name: "López", role: "MEMBER", gym_id: "g1", gym_name: "Gym", gym_plan_tier: "pro", account_type: "personal", gym_plan_features: ["tracking"], has_photo: false },
    login: vi.fn(), logout: vi.fn(), refreshMe: vi.fn(), can: () => false,
  }),
}));

const S = (n: number, name: string) => ({ id: `s${n}`, day_index: n, name, focus: [], est_minutes: 50, status: "planned",
  exercises: [{ id: `e${n}`, exercise_id: "x", exercise_name: `Ejercicio ${name}`, primary_muscle: "chest", position: 1, role: "main", sets: 3, reps_min: 8, reps_max: 10, rest_seconds: 90, rir_target: 2, justification: "" }] });
const PLAN = { id: "p1", name: "Mi rutina", goal: "hypertrophy", status: "active", created_at: "2026-11-01T00:00:00Z", generator_version: "rules-1.1",
  rationale: [], warnings: [], weekly_sets: {}, params: {}, sessions: [S(1, "Empuje"), S(2, "Tirón"), S(3, "Piernas")] };
const log = (session_id: string, finished: Date) => ({ id: `l-${session_id}`, session_id, session_name: "x", status: "completed", started_at: finished.toISOString(), finished_at: finished.toISOString(), feeling: 3, working_sets: 9, volume_kg: 1000 });

/** Servidor simulado con SOLO las rutas que existen en el backend: lo demás da 404 (como la API real). */
function serve(history: unknown[]) {
  vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
    const path = new URL(String(url), "http://x").pathname;
    const ok = (b: unknown) => Promise.resolve(new Response(JSON.stringify(b), { status: 200 }));
    if (path === "/me/workouts/current") return ok(null);
    if (path === "/me/workout-plans") return ok([{ id: "p1", name: "Mi rutina", goal: "hypertrophy", status: "active", created_at: "2026-11-01T00:00:00Z" }]);
    if (path === "/workout-plans/p1") return ok(PLAN);
    if (path === "/me/workouts") return ok(history);
    return Promise.resolve(new Response(JSON.stringify({ detail: "No encontrado" }), { status: 404 }));
  });
}

afterEach(() => vi.restoreAllMocks());

describe("Inicio: entrenamiento de hoy / siguiente", () => {
  it("con una rutina recién generada muestra su primera sesión como entrenamiento de hoy", async () => {
    serve([]);
    render(<MemoryRouter><MemberHome /></MemoryRouter>);
    expect(await screen.findByText("Empuje")).toBeInTheDocument();
    expect(screen.getByText("Tu entrenamiento de hoy")).toBeInTheDocument();
    expect(screen.queryByText(/Aún no tienes una rutina activa/)).not.toBeInTheDocument();
  });

  it("si ya entrenaste hoy, avisa y muestra la siguiente sesión del ciclo", async () => {
    serve([log("s1", new Date())]);
    render(<MemoryRouter><MemberHome /></MemoryRouter>);
    expect(await screen.findByText("Tirón")).toBeInTheDocument();
    expect(screen.getByText("Tu siguiente sesión")).toBeInTheDocument();
    expect(screen.getByText(/Hoy ya has entrenado/)).toBeInTheDocument();
  });

  it("sin entrenar hoy pero con la 1 completada ayer, hoy toca la 2", async () => {
    serve([log("s1", new Date(Date.now() - 86400000 * 1.5))]);
    render(<MemoryRouter><MemberHome /></MemoryRouter>);
    expect(await screen.findByText("Tirón")).toBeInTheDocument();
    expect(screen.getByText("Tu entrenamiento de hoy")).toBeInTheDocument();
  });
});
