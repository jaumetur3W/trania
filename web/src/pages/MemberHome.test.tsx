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

describe("Rutina: el lápiz edita ejercicios, series y día", () => {
  const put = () => {
    const puts: { url: string; body: any }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const u = String(url).split("?")[0];
      if (init?.method === "PUT") { puts.push({ url: u, body: JSON.parse(String(init.body)) }); return json(PLAN); }
      if (u.endsWith("/exercises")) return json([
        { id: "x1", name: "Curl de bíceps", primary_muscle: "biceps", reps_min: 10, reps_max: 15 },
        { id: "e-Press Cuerpo A", name: "Press Cuerpo A", primary_muscle: "chest", reps_min: 8, reps_max: 10 },
      ]);
      return json(PLAN);
    });
    return puts;
  };
  const open = async (name = "Cuerpo A", changed = vi.fn(), status = "active") => {
    render(<MemoryRouter><PlanView plan={{ ...PLAN, status } as WorkoutPlan} onChanged={changed} /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: new RegExp(`^Editar ${name} \\(día`) }));
    return changed;
  };

  beforeEach(() => vi.useRealTimers());

  it("ya no hay selector de día en la tarjeta: el día se asigna desde el lápiz", async () => {
    put();
    render(<MemoryRouter><PlanView plan={PLAN} onChanged={() => {}} /></MemoryRouter>);
    expect(screen.queryByLabelText(/Día de la semana de/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Editar Cuerpo/ })).toHaveLength(3);
    expect(screen.getByText("Lunes")).toBeInTheDocument();                          // el día asignado se ve en la tarjeta
  });

  it("cambiar el día guarda el día y los mismos ejercicios (si está ocupado, el servidor intercambia)", async () => {
    const puts = put();
    const changed = await open();
    await userEvent.selectOptions(screen.getByLabelText("Día de la semana"), "2");
    await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(changed).toHaveBeenCalled());
    expect(puts).toHaveLength(1);
    expect(puts[0].url).toContain("/workout-plans/p1/sessions/s1");
    expect(puts[0].body).toEqual({ weekday: 2, exercises: [{ id: "e-Press Cuerpo A", sets: 3, reps_min: 8, reps_max: 10 }] });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();                     // se cierra al guardar
  });

  it("sin tocar el día no se envía weekday; «Sin día fijo» lo quita", async () => {
    const puts = put();
    await open();
    await userEvent.clear(screen.getByLabelText("Series de Press Cuerpo A"));
    await userEvent.type(screen.getByLabelText("Series de Press Cuerpo A"), "5");
    await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].body).toEqual({ exercises: [{ id: "e-Press Cuerpo A", sets: 5, reps_min: 8, reps_max: 10 }] });
  });

  it("«Sin día fijo» quita el día de la sesión", async () => {
    const puts = put();
    await open("Cuerpo C");
    await userEvent.selectOptions(screen.getByLabelText("Día de la semana"), "");
    await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].body.weekday).toBeNull();
  });

  it("permite añadir un ejercicio del catálogo, reordenar y quitar", async () => {
    const puts = put();
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Añadir ejercicio" }));
    await userEvent.type(screen.getByLabelText("Buscar ejercicio"), "curl");
    expect(screen.queryByRole("button", { name: /Press Cuerpo A · / })).not.toBeInTheDocument();    // los que ya están no se ofrecen
    await userEvent.click(await screen.findByRole("button", { name: /Curl de bíceps · Bíceps/ }));
    expect(screen.getByLabelText("Series de Curl de bíceps")).toHaveValue("3");
    expect(screen.getByLabelText("Repeticiones mínimas de Curl de bíceps")).toHaveValue("10");

    await userEvent.click(screen.getByRole("button", { name: "Subir Curl de bíceps" }));
    await userEvent.click(screen.getByRole("button", { name: "Quitar Press Cuerpo A" }));
    await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].body.exercises).toEqual([{ exercise_id: "x1", sets: 3, reps_min: 10, reps_max: 15 }]);
  });

  it("no deja guardar valores inválidos ni una sesión vacía y lo explica", async () => {
    const puts = put();
    await open();
    const save = screen.getByRole("button", { name: "Guardar cambios" });
    await userEvent.clear(screen.getByLabelText("Repeticiones mínimas de Press Cuerpo A"));
    await userEvent.type(screen.getByLabelText("Repeticiones mínimas de Press Cuerpo A"), "12");
    expect(screen.getByText(/mínimas no pueden superar a las máximas/)).toBeInTheDocument();
    expect(save).toBeDisabled();
    await userEvent.clear(screen.getByLabelText("Repeticiones mínimas de Press Cuerpo A"));
    await userEvent.type(screen.getByLabelText("Repeticiones mínimas de Press Cuerpo A"), "6");
    await userEvent.click(screen.getByRole("button", { name: "Quitar Press Cuerpo A" }));
    expect(screen.getByText(/al menos un ejercicio/)).toBeInTheDocument();
    expect(save).toBeDisabled();
    expect(puts).toHaveLength(0);
  });

  it("si el servidor rechaza el cambio se muestra el motivo y el editor sigue abierto", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => json({ detail: "Solo se puede editar la rutina activa" }, 409));
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(await screen.findByText("Solo se puede editar la rutina activa")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeInTheDocument();
  });

  it("una rutina archivada no se puede editar", () => {
    put();
    render(<MemoryRouter><PlanView plan={{ ...PLAN, status: "archived" } as WorkoutPlan} onChanged={() => {}} /></MemoryRouter>);
    expect(screen.queryByRole("button", { name: /^Editar Cuerpo/ })).not.toBeInTheDocument();
  });
});
