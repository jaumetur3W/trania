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

/** API simulada del runner: guarda las series que se registran/corrigen/borran para que se vean tras recargar. */
function mockRunner(opts: { hint?: object | null } = {}) {
  const calls: { method: string; url: string; body?: Record<string, any> }[] = [];
  let sets: any[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
    const u = String(url), method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (method !== "GET") calls.push({ method, url: u, body });
    if (method === "POST" && u.includes("/sets")) {
      const s = { id: `s${sets.length + 1}`, set_number: sets.length + 1, reps: body.reps, weight_kg: body.weight_kg, rir: body.rir, rpe: null, is_warmup: body.is_warmup, new_records: ["est_1rm"] };
      sets = [...sets, s];
      return json({ ...s, next_load_hint: opts.hint ?? null }, 201);
    }
    if (method === "PATCH" && u.includes("/sets/")) {
      sets = sets.map((s) => (u.endsWith(s.id) ? { ...s, ...body } : s));
      return json(sets.find((s) => u.endsWith(s.id)));
    }
    if (method === "DELETE" && u.includes("/sets/")) { sets = sets.filter((s) => !u.endsWith(s.id)); return Promise.resolve(new Response(null, { status: 204 })); }
    return json({ ...base, exercises: [exLog(sets)] });
  });
  return calls;
}

describe("Sesión de entrenamiento", () => {
  it("muestra una fila por serie objetivo con lo de la última vez y la carga aceptada precargada, y registra con ✓", async () => {
    const calls = mockRunner();
    renderRunner();
    expect(await screen.findByText("Press de banca con barra")).toBeInTheDocument();
    expect(screen.getByText(/Recomendación aceptada/)).toBeInTheDocument();
    // tres filas pendientes (objetivo 3 series) con la columna «Anterior»
    expect(screen.getAllByRole("group", { name: /serie \d pendiente/ })).toHaveLength(3);
    expect(screen.getAllByText("40×10")).toHaveLength(1);                                    // la serie 1 de la última vez
    expect(screen.getByLabelText("Peso serie 1")).toHaveValue("42.5");                       // la carga sugerida
    await userEvent.clear(screen.getByLabelText("Peso serie 1"));
    await userEvent.type(screen.getByLabelText("Peso serie 1"), "45");
    await userEvent.click(screen.getByRole("button", { name: "Registrar serie 1" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "POST")).toHaveLength(1));
    expect(calls[0].body).toMatchObject({ reps: 10, weight_kg: 45, rir: 2, is_warmup: false });
    expect(await screen.findByRole("group", { name: "serie 1 hecha" })).toBeInTheDocument();
    expect(await screen.findByText(/nueva marca/i)).toBeInTheDocument();
    expect(await screen.findByRole("timer")).toHaveTextContent("1:30");                       // descanso visible tras la serie
    // las siguientes series siguen el peso de la última de hoy
    expect(screen.getByLabelText("Peso serie 2")).toHaveValue("45");
  });

  it("Enter en una fila pendiente la registra, y lo escrito en una fila hecha se guarda al salir del campo", async () => {
    const calls = mockRunner();
    renderRunner();
    await screen.findByText("Press de banca con barra");
    await userEvent.type(screen.getByLabelText("Repeticiones serie 1"), "{Enter}");
    await waitFor(() => expect(calls.filter((c) => c.method === "POST")).toHaveLength(1));
    await screen.findByRole("group", { name: "serie 1 hecha" });
    await userEvent.clear(screen.getByLabelText("Repeticiones serie 1"));
    await userEvent.type(screen.getByLabelText("Repeticiones serie 1"), "8");
    await userEvent.tab();
    await waitFor(() => expect(calls.some((c) => c.method === "PATCH")).toBe(true));
    expect(calls.find((c) => c.method === "PATCH")?.body).toMatchObject({ reps: 8 });
  });

  it("pulsar el ✓ de una serie hecha la deshace", async () => {
    const calls = mockRunner();
    renderRunner();
    await screen.findByText("Press de banca con barra");
    await userEvent.click(screen.getByRole("button", { name: "Registrar serie 1" }));
    await userEvent.click(await screen.findByRole("button", { name: "Deshacer serie 1" }));
    await waitFor(() => expect(calls.some((c) => c.method === "DELETE")).toBe(true));
    expect(await screen.findByRole("group", { name: "serie 1 pendiente" })).toBeInTheDocument();
  });

  it("elimina series pendientes y hechas: la fila desaparece y la hecha se borra en el servidor", async () => {
    const calls = mockRunner();
    renderRunner();
    await screen.findByText("Press de banca con barra");
    await userEvent.click(screen.getByRole("button", { name: "Eliminar serie 3" }));
    expect(screen.getAllByRole("group", { name: /serie \d pendiente/ })).toHaveLength(2);
    expect(calls).toHaveLength(0);                                                             // una pendiente no está guardada
    await userEvent.click(screen.getByRole("button", { name: "Registrar serie 1" }));
    await screen.findByRole("group", { name: "serie 1 hecha" });
    await userEvent.click(screen.getByRole("button", { name: "Eliminar serie 1" }));
    await waitFor(() => expect(calls.some((c) => c.method === "DELETE" && c.url.endsWith("/sets/s1"))).toBe(true));
    await waitFor(() => expect(screen.queryByRole("group", { name: "serie 1 hecha" })).not.toBeInTheDocument());
    expect(screen.getAllByRole("group", { name: /serie \d pendiente/ })).toHaveLength(1);       // no reaparece como pendiente
    await userEvent.click(screen.getByRole("button", { name: "Añadir serie" }));
    expect(screen.getAllByRole("group", { name: /serie \d pendiente/ })).toHaveLength(2);
  });

  it("al recargar tras registrar una serie no aparece «Cargando…» (movería la pantalla)", async () => {
    mockRunner();
    renderRunner();
    await screen.findByText("Press de banca con barra");
    // la recarga se deja pendiente para ver la pantalla mientras dura
    const api = vi.mocked(globalThis.fetch).getMockImplementation()!;
    let release = () => {}, reloading = false;
    vi.mocked(globalThis.fetch).mockImplementation((url, init) => {
      if ((init?.method ?? "GET") !== "GET") return api(url, init);
      reloading = true;
      return new Promise((resolve) => { release = () => resolve(api(url, init)); });
    });
    await userEvent.click(screen.getByRole("button", { name: "Registrar serie 1" }));
    await waitFor(() => expect(reloading).toBe(true));
    expect(screen.queryByText("Cargando…")).not.toBeInTheDocument();
    release();
    expect(await screen.findByRole("group", { name: "serie 1 hecha" })).toBeInTheDocument();
  });

  it("al llegar al objetivo ofrece subir el peso: «Subir a…» cambia las series siguientes, «Ahora no» no cambia nada", async () => {
    const hint = { from_kg: 45, to_kg: 47.5, reps_min: 6, reps_max: 10, message: "Has llegado a 10 repeticiones: prueba 47.5 kg en la siguiente serie y vuelve a 6–10." };
    mockRunner({ hint });
    renderRunner();
    await screen.findByText("Press de banca con barra");
    await userEvent.clear(screen.getByLabelText("Peso serie 1"));
    await userEvent.type(screen.getByLabelText("Peso serie 1"), "45");
    await userEvent.click(screen.getByRole("button", { name: "Registrar serie 1" }));
    expect(await screen.findByText(/¡Objetivo alcanzado!/)).toBeInTheDocument();
    expect(screen.getByText(/prueba 47\.5 kg/)).toBeInTheDocument();
    expect(screen.getByLabelText("Peso serie 2")).toHaveValue("45");                       // nada cambia solo

    await userEvent.click(screen.getByRole("button", { name: "Subir a 47.5 kg" }));
    expect(screen.queryByText(/¡Objetivo alcanzado!/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Peso serie 2")).toHaveValue("47.5");
    expect(screen.getByLabelText("Repeticiones serie 2")).toHaveValue("6");               // vuelve al principio del rango
    expect(screen.getByLabelText("Peso serie 3")).toHaveValue("47.5");
    expect(screen.getByText(/Las próximas series están a 47\.5 kg/)).toBeInTheDocument();
  });

  it("«Ahora no» descarta la pista y deja los valores como estaban", async () => {
    mockRunner({ hint: { from_kg: 45, to_kg: 47.5, reps_min: 6, reps_max: 10, message: "Has llegado a 10 repeticiones: prueba 47.5 kg." } });
    renderRunner();
    await screen.findByText("Press de banca con barra");
    await userEvent.click(screen.getByRole("button", { name: "Registrar serie 1" }));
    await userEvent.click(await screen.findByRole("button", { name: "Ahora no" }));
    expect(screen.queryByText(/¡Objetivo alcanzado!/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Peso serie 2")).toHaveValue("42.5");
  });

  it("permite añadir series extra y un calentamiento, que se registra sin RIR", async () => {
    const calls = mockRunner();
    renderRunner();
    await screen.findByText("Press de banca con barra");
    await userEvent.click(screen.getByRole("button", { name: "Añadir serie" }));
    expect(screen.getAllByRole("group", { name: /serie \d pendiente/ })).toHaveLength(4);
    await userEvent.click(screen.getByRole("button", { name: "Calentamiento" }));
    const warm = screen.getByRole("group", { name: "calentamiento pendiente" });
    expect(warm).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("Peso calentamiento"));
    await userEvent.type(screen.getByLabelText("Peso calentamiento"), "20");
    await userEvent.click(screen.getByRole("button", { name: "Registrar calentamiento" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "POST")).toHaveLength(1));
    expect(calls[0].body).toMatchObject({ weight_kg: 20, rir: null, is_warmup: true });
    expect(await screen.findByRole("group", { name: "calentamiento hecho" })).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent("1:00");                            // el descanso tras calentar es más corto
  });

  it("no registra valores inválidos y lo explica", async () => {
    const calls = mockRunner();
    renderRunner();
    await screen.findByText("Press de banca con barra");
    await userEvent.clear(screen.getByLabelText("Repeticiones serie 1"));
    await userEvent.click(screen.getByRole("button", { name: "Registrar serie 1" }));
    expect(await screen.findByText(/Revisa los valores/)).toBeInTheDocument();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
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
