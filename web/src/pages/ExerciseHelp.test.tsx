import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorkoutPlan } from "../api";
import { ExerciseHelp } from "./ExerciseHelp";
import { PlanView } from "./Training";
import WorkoutRunner from "./Workout";

const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } }));
afterEach(() => vi.restoreAllMocks());

const ctx = { role: "main", sets: 4, reps_min: 6, reps_max: 10, rest_seconds: 150, rir_target: 2, justification: "Ejercicio principal de pecho." };

describe("«?» de un ejercicio", () => {
  it("cada botón abre su respuesta, pulsarlo de nuevo la cierra y solo hay una abierta", async () => {
    render(<ExerciseHelp name="Press de banca" ctx={ctx} />);
    expect(screen.queryByRole("region")).not.toBeInTheDocument();

    const rest = screen.getByRole("button", { name: "¿Por qué este descanso? (Press de banca)" });
    expect(rest).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(rest);
    expect(rest).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("region", { name: "¿Por qué este descanso?" })).toHaveTextContent("Descansas 2 min 30 s entre series");

    await userEvent.click(screen.getByRole("button", { name: "¿Qué es el RIR? (Press de banca)" }));
    expect(screen.getAllByRole("region")).toHaveLength(1);                                  // la del descanso se cierra
    expect(screen.getByRole("region", { name: "¿Qué es el RIR?" })).toHaveTextContent("RIR 2 = podrías hacer 2 más");

    await userEvent.click(screen.getByRole("button", { name: "¿Qué es el RIR? (Press de banca)" }));
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
  });

  it("respuestas de reps y de por qué este ejercicio", async () => {
    render(<ExerciseHelp name="Press de banca" ctx={ctx} />);
    await userEvent.click(screen.getByRole("button", { name: /¿Por qué estas series y repeticiones\?/ }));
    expect(screen.getByRole("region")).toHaveTextContent(/4 series de 6–10.*Más o menos repeticiones/);
    await userEvent.click(screen.getByRole("button", { name: /¿Por qué este ejercicio y por qué ahora\?/ }));
    expect(screen.getByRole("region")).toHaveTextContent(/principal de la sesión.*Ejercicio principal de pecho/);
  });

  it("en modo plegable empieza como un solo «?» y se puede volver a ocultar", async () => {
    render(<ExerciseHelp collapsible name="Remo" ctx={ctx} topics={["why", "rest"]} />);
    expect(screen.queryByRole("button", { name: /¿Qué es el RIR\?/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ayuda sobre Remo" }));
    expect(screen.getAllByRole("button").filter((b) => /Remo\)$/.test(b.getAttribute("aria-label") ?? ""))).toHaveLength(2);   // solo los dos temas pedidos
    await userEvent.click(screen.getByRole("button", { name: "¿Por qué este descanso? (Remo)" }));
    expect(screen.getByRole("region")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ocultar la ayuda sobre Remo" }));
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ayuda sobre Remo" })).toBeInTheDocument();
  });
});

describe("en la rutina", () => {
  const PLAN = {
    id: "p1", member_id: "m1", name: "Rutina", goal: "strength", status: "active", generator_version: "rules-1.2", created_at: "2026-11-20T10:00:00Z",
    rationale: [], warnings: [], weekly_sets: {}, params: {},
    sessions: [{ id: "s1", day_index: 1, weekday: null, name: "Día A", focus: [], est_minutes: 45, status: "planned", exercises: [
      { id: "e1", exercise_id: "x1", exercise_name: "Sentadilla", primary_muscle: "quads", position: 1, role: "main", sets: 4, reps_min: 3, reps_max: 5, rest_seconds: 210, rir_target: 2, justification: "Ejercicio principal de cuádriceps." },
    ] }],
  } as unknown as WorkoutPlan;

  it("cada ejercicio tiene su «?», con el objetivo de la rutina en la respuesta", async () => {
    render(<MemoryRouter><PlanView plan={PLAN} /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: "Ayuda sobre Sentadilla" }));
    await userEvent.click(screen.getByRole("button", { name: /¿Por qué estas series y repeticiones\?/ }));
    const panel = screen.getByRole("region", { name: "¿Por qué estas series y repeticiones?" });
    expect(panel).toHaveTextContent(/Tu objetivo es ganar fuerza/);
    expect(panel).toHaveTextContent(/rango de fuerza/);
  });
});

describe("en el entrenamiento", () => {
  const exLog = {
    id: "el1", exercise_id: "x1", exercise_name: "Press de banca con barra", primary_muscle: "chest", position: 1, target_sets: 3, reps_min: 6, reps_max: 10,
    rest_seconds: 90, rir_target: 2, sets: [], last_session: { on: "2026-11-24", sets: [{ reps: 10, weight_kg: 42.5, rir: 2 }, { reps: 9, weight_kg: 42.5, rir: 2 }] },
    best: {}, suggested_weight_kg: 42.5, suggestion_note: null, substituted_for_exercise_id: null, role: "main", justification: "Ejercicio principal de pecho.",
  };
  const log = { id: "l1", session_name: "Cuerpo A", status: "in_progress", started_at: new Date().toISOString(), finished_at: null, feeling: null, recommendations: [], new_records: [], exercises: [exLog] };
  const renderRunner = () => render(<MemoryRouter initialEntries={["/training/session/l1"]}><Routes><Route path="/training/session/:logId" element={<WorkoutRunner />} /></Routes></MemoryRouter>);

  it("recuerda la última vez (fecha, peso y repeticiones) y el «?» del peso lo explica", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => json(log));
    renderRunner();
    expect(await screen.findByText(/Última vez \(24 nov\)/)).toHaveTextContent("42.5 kg × 10 · 42.5 kg × 9");
    expect(screen.getByLabelText("Peso serie 1")).toHaveValue("42.5");                       // y lo precarga
    await userEvent.click(screen.getByRole("button", { name: /¿Por qué este peso\?/ }));
    const panel = screen.getByRole("region", { name: "¿Por qué este peso?" });
    expect(within(panel).getByText(/La última vez \(24 de noviembre\) hiciste 42.5 kg × 10, 42.5 kg × 9/)).toBeInTheDocument();
  });

  it("sin historial no inventa una «última vez» y el «?» explica cómo empezar", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => json({ ...log, exercises: [{ ...exLog, last_session: null, suggested_weight_kg: null }] }));
    renderRunner();
    await screen.findByText("Press de banca con barra");
    expect(screen.queryByText(/Última vez \(/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /¿Por qué este peso\?/ }));
    expect(screen.getByRole("region")).toHaveTextContent(/Todavía no tienes historial/);
  });
});
