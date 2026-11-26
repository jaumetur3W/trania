import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCountdown, defaultWeight, mmss, parseRestPrefs, restSecondsFor, DEFAULT_REST_PREFS, REST_PRESETS } from "../lib";
import WorkoutRunner from "./Workout";

const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status }));
const exLog = (sets: unknown[] = []) => ({
  id: "el1", exercise_id: "x1", exercise_name: "Press de banca con barra", primary_muscle: "chest", position: 1, target_sets: 3, reps_min: 6, reps_max: 10,
  rest_seconds: 90, rir_target: 2, sets, last_session: { on: "2026-11-01", sets: [{ reps: 10, weight_kg: 40, rir: 2 }] }, best: { est_1rm: 55 },
  suggested_weight_kg: 42.5, suggestion_note: "Recomendación aceptada: sube a 42.5", substituted_for_exercise_id: null,
});
const base = { id: "l1", session_name: "Cuerpo completo A", status: "in_progress", started_at: new Date().toISOString(), finished_at: null, feeling: null, recommendations: [], new_records: [] };

beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

function renderRunner() {
  return render(<MemoryRouter initialEntries={["/training/session/l1"]}><Routes>
    <Route path="/training/session/:logId" element={<WorkoutRunner />} />
    <Route path="/training" element={<p>pantalla entrenar</p>} />
  </Routes></MemoryRouter>);
}

describe("Sesión de entrenamiento", () => {
  it("muestra objetivos, última vez y la carga aceptada, y registra una serie con el peso precargado", async () => {
    const posts: { url: string; body: Record<string, unknown> }[] = [];
    let sets: unknown[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const u = String(url);
      if (init?.method === "POST" && u.includes("/sets")) {
        const body = JSON.parse(String(init.body)); posts.push({ url: u, body });
        sets = [{ id: "s1", set_number: 1, reps: body.reps, weight_kg: body.weight_kg, rir: body.rir, rpe: null, is_warmup: false, new_records: [] }];
        return json({ ...(sets[0] as object), new_records: ["est_1rm"] }, 201);
      }
      return json({ ...base, exercises: [exLog(sets)] });
    });
    renderRunner();
    expect(await screen.findByText("Press de banca con barra")).toBeInTheDocument();
    expect(screen.getByText("40×10")).toBeInTheDocument();                           // columna «Anterior» de la serie 1
    expect(screen.getByText(/Recomendación aceptada/)).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(1 + 3);                          // cabecera + 3 series objetivo
    expect(screen.getByLabelText("Peso serie 1")).toHaveValue("42.5");               // la carga sugerida
    await userEvent.clear(screen.getByLabelText("Peso serie 1"));
    await userEvent.type(screen.getByLabelText("Peso serie 1"), "45");
    await userEvent.click(screen.getByRole("button", { name: "Registrar serie 1" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0].body).toMatchObject({ reps: 10, weight_kg: 45, rir: 2, is_warmup: false });
    expect(await screen.findByText(/nueva marca/i)).toBeInTheDocument();
    expect(await screen.findByRole("timer")).toHaveTextContent("1:30");              // descanso visible tras la serie
  });

  it("termina la sesión y muestra marcas y recomendaciones explicadas", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const u = String(url);
      if (init?.method === "POST" && u.endsWith("/finish")) return json({ ...base, status: "completed", exercises: [exLog()], new_records: ["Press de banca con barra · 1RM estimado"],
        recommendations: [{ id: "r1", member_id: "m", exercise_id: "x1", exercise_name: "Press de banca con barra", kind: "increase_load", message: "Sube la carga de 40 kg a 42.5 kg", reasons: ["tope de repeticiones dos sesiones seguidas"], confidence: "medium", details: {}, status: "pending", created_at: "2026-11-09T10:00:00Z" }] });
      return json({ ...base, exercises: [exLog()] });
    });
    renderRunner();
    await screen.findByText("Press de banca con barra");
    await userEvent.click(screen.getByRole("button", { name: "Terminar" }));
    await userEvent.click(screen.getByRole("button", { name: "Bien" }));
    await userEvent.click(screen.getByRole("button", { name: /guardar y terminar/i }));
    expect(await screen.findByText("¡Sesión completada!")).toBeInTheDocument();
    expect(screen.getByText(/1RM estimado/)).toBeInTheDocument();
    expect(screen.getByText(/Sube la carga de 40 kg a 42.5 kg/)).toBeInTheDocument();
    expect(screen.getByText(/nada cambia hasta que las aceptes/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aceptar" })).toBeInTheDocument();
  });

  it("avisa de errores de la API al registrar una serie", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((_u, init) => init?.method === "POST" ? json({ detail: "La sesión ya está cerrada" }, 409) : json({ ...base, exercises: [exLog()] }));
    renderRunner();
    await screen.findByText("Press de banca con barra");
    await userEvent.click(screen.getByRole("button", { name: "Registrar serie 1" }));
    expect(await screen.findByText("La sesión ya está cerrada")).toBeInTheDocument();
  });

  it("una serie marcada como calentamiento se envía sin RIR, y se puede añadir y deshacer", async () => {
    const posts: Record<string, unknown>[] = []; const dels: string[] = [];
    let sets: unknown[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const u = String(url);
      if (init?.method === "POST" && u.includes("/sets")) {
        const b = JSON.parse(String(init.body)); posts.push(b);
        sets = [{ id: "s1", set_number: 1, reps: b.reps, weight_kg: b.weight_kg, rir: b.rir, rpe: null, is_warmup: b.is_warmup, new_records: [] }];
        return json({ ...(sets[0] as object) }, 201);
      }
      if (init?.method === "DELETE") { dels.push(u); sets = []; return Promise.resolve(new Response(null, { status: 204 })); }
      return json({ ...base, exercises: [exLog(sets)] });
    });
    renderRunner();
    await screen.findByText("Press de banca con barra");
    await userEvent.click(screen.getByRole("button", { name: "Serie 1: normal" }));       // tocar el nº → calentamiento
    expect(screen.queryByLabelText("RIR serie 1")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Registrar serie 1" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({ is_warmup: true, rir: null });
    await userEvent.click(await screen.findByRole("button", { name: "Deshacer serie 1" }));
    await waitFor(() => expect(dels).toHaveLength(1));
    const rows = screen.getAllByRole("row").length;
    await userEvent.click(screen.getByRole("button", { name: /añadir serie/i }));
    expect(screen.getAllByRole("row")).toHaveLength(rows + 1);
  });

  it("permite configurar un descanso fijo (p. ej. 2:30 / 150s) y usarlo al registrar una serie", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const u = String(url);
      if (init?.method === "POST" && u.includes("/sets")) {
        const body = JSON.parse(String(init.body));
        return json({ id: "s1", set_number: 1, reps: body.reps, weight_kg: body.weight_kg, rir: body.rir, rpe: null, is_warmup: false, new_records: [] }, 201);
      }
      return json({ ...base, exercises: [exLog()] });
    });
    renderRunner();
    await screen.findByText("Press de banca con barra");
    await userEvent.click(screen.getByRole("button", { name: "Configurar descanso" }));
    await userEvent.click(screen.getByRole("button", { name: "2:30" }));
    await userEvent.click(screen.getByRole("button", { name: "Registrar serie 1" }));
    expect(await screen.findByRole("timer")).toHaveTextContent("2:30");
  });
});

describe("utilidades", () => {
  it("formatea tiempos, presets de descanso y elige el peso inicial", () => {
    expect(mmss(75)).toBe("1:15"); expect(mmss(5)).toBe("0:05"); expect(mmss(150)).toBe("2:30");
    expect(REST_PRESETS).toEqual([60, 90, 120, 150, 180]);
    expect(restSecondsFor(150, false, DEFAULT_REST_PREFS)).toBe(150);
    expect(restSecondsFor(0, false, DEFAULT_REST_PREFS)).toBe(150);
    expect(restSecondsFor(150, true, DEFAULT_REST_PREFS)).toBe(60);
    expect(restSecondsFor(90, false, { auto: true, fixedSeconds: 180 })).toBe(180);
    expect(parseRestPrefs('{"auto":false,"fixedSeconds":150}')).toEqual({ auto: false, fixedSeconds: 150 });
    expect(defaultWeight([], 42.5, 40)).toBe(42.5);
    expect(defaultWeight([], null, 40)).toBe(40);
    expect(defaultWeight([], null, null)).toBe(0);
    expect(defaultWeight([{ weight_kg: 20, is_warmup: true }, { weight_kg: 50, is_warmup: false }], 42.5, 40)).toBe(50);
  });

  it("la cuenta atrás baja, admite +15 s y se detiene en 0", () => {
    vi.useFakeTimers();
    let api!: ReturnType<typeof useCountdown>;
    function Probe() { api = useCountdown(); return <span>{api.left}</span>; }
    render(<Probe />);
    act(() => api.start(3));
    act(() => { vi.advanceTimersByTime(1000); });
    expect(api.left).toBe(2);
    act(() => api.add(15));
    expect(api.left).toBe(17);
    act(() => { vi.advanceTimersByTime(17000); });
    expect(api.left).toBe(0);
    expect(api.running).toBe(false);
  });
});
