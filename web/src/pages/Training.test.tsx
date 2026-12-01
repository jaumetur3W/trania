import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MyTraining, PlanView, ProfileForm, RegenerateButton } from "./Training";

const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status }));
const plan = {
  id: "w1", member_id: "m1", name: "Rutina de hipertrofia · 2 días", goal: "hypertrophy", status: "active", generator_version: "rules-1.0", created_at: "2026-11-09T10:00:00Z",
  rationale: [{ code: "split", message: "Estructura semanal: 2 sesiones de cuerpo completo" }], warnings: ["Aviso de prueba", "Rutina orientativa… no sustituye a un profesional"],
  weekly_sets: { chest: 9, quads: 6 },
  sessions: [{ id: "s1", day_index: 1, name: "Cuerpo completo A", focus: ["chest"], est_minutes: 55, status: "planned", exercises: [
    { id: "e1", exercise_id: "x", exercise_name: "Press de banca con barra", primary_muscle: "chest", position: 1, role: "main", sets: 4, reps_min: 6, reps_max: 10, rest_seconds: 120, rir_target: 2, justification: "j" }] }],
};

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("Entrenamiento", () => {
  it("PlanView muestra series, repeticiones, RIR y la justificación de las decisiones", () => {
    render(<PlanView plan={plan} />);
    expect(screen.getByText("Press de banca con barra")).toBeInTheDocument();
    expect(screen.getByText(/4 × 6–10/)).toBeInTheDocument();
    expect(screen.getByText(/RIR 2/)).toBeInTheDocument();
    expect(screen.getByText(/¿Por qué esta rutina\?/)).toBeInTheDocument();
    expect(screen.getByText(/Estructura semanal/)).toBeInTheDocument();
    expect(screen.getByText(/no sustituye a un profesional/)).toBeInTheDocument();
  });

  it("el perfil exige consentimiento y envía los datos al guardar", async () => {
    const calls: { url: string; body: string }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => { calls.push({ url: String(url), body: String(init?.body ?? "") }); return json({}); });
    const saved = vi.fn();
    render(<ProfileForm base="/me" profile={null} onSaved={saved} />);
    const consent = screen.getByRole("checkbox", { name: /consiento/i });
    expect(consent).not.toBeChecked();
    await userEvent.click(consent);
    await userEvent.click(screen.getByRole("button", { name: /guardar perfil/i }));
    await vi.waitFor(() => expect(saved).toHaveBeenCalled());
    const sent = JSON.parse(calls[0].body);
    expect(calls[0].url).toContain("/me/sport-profile");
    expect(sent.health_data_consent).toBe(true);
    expect(sent.goal).toBe("hypertrophy");
  });

  it("el socio sin perfil ve el formulario; con perfil y rutina ve su sesión sugerida", async () => {
    const profile = { member_id: "m1", goal: "hypertrophy", experience_level: "beginner", days_per_week: 2, session_minutes: 60, equipment: ["dumbbell"], limitations: [], limitations_note: null, height_cm: null, weight_kg: null, sports_history: null, health_data_consent_at: "2026-11-09T10:00:00Z" };
    let hasProfile = false;
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const u = String(url);
      if (u.includes("/me/sport-profile")) return hasProfile ? json(profile) : json({ detail: "El socio aún no tiene perfil deportivo" }, 404);
      if (u.includes("/me/workouts/current")) return json(null);
      if (/\/me\/(recommendations|records|workouts)/.test(u)) return json([]);
      if (u.includes("/me/workout-plans")) return json([{ id: "w1", name: plan.name, goal: "hypertrophy", status: "active", created_at: plan.created_at }]);
      if (u.includes("/workout-plans/w1")) return json(plan);
      return json({});
    });
    const { unmount } = render(<MemoryRouter><MyTraining /></MemoryRouter>);
    expect(await screen.findByText(/cuéntanos sobre ti/i)).toBeInTheDocument();
    unmount();
    hasProfile = true;
    render(<MemoryRouter><MyTraining /></MemoryRouter>);
    expect(await screen.findByText("Cuerpo completo A", { selector: "h3" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /regenerar mi rutina/i })).toBeInTheDocument();
  });
});

describe("reordenar días de la rutina", () => {
  it("sube un día: envía el orden completo con los dos intercambiados y recarga", async () => {
    const calls: { url: string; body: { session_ids: string[] } }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      if (init?.method === "PUT") { calls.push({ url: String(url), body: JSON.parse(String(init.body)) }); return Promise.resolve(new Response("{}", { status: 200 })); }
      return Promise.resolve(new Response("{}", { status: 200 }));
    });
    const onChanged = vi.fn();
    const mk = (n: number) => ({ id: `s${n}`, day_index: n, name: `Sesión ${n}`, focus: [], est_minutes: 50, status: "planned", exercises: [] });
    const plan = { id: "p1", name: "Plan", goal: "hypertrophy", status: "active", created_at: "2026-11-01T00:00:00Z", generator_version: "rules-1.1", rationale: [], warnings: [], weekly_sets: {}, params: {}, sessions: [mk(1), mk(2), mk(3)] };
    render(<MemoryRouter><PlanView plan={plan as never} onChanged={onChanged} /></MemoryRouter>);
    expect(screen.getByRole("button", { name: "Subir Sesión 1 un día" })).toBeDisabled();            // la primera no sube
    expect(screen.getByRole("button", { name: "Bajar Sesión 3 un día" })).toBeDisabled();            // la última no baja
    await userEvent.click(screen.getByRole("button", { name: "Subir Sesión 3 un día" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(calls[0].url).toContain("/workout-plans/p1/sessions/order");
    expect(calls[0].body.session_ids).toEqual(["s1", "s3", "s2"]);
  });
  it("una rutina archivada o sin onChanged no muestra los botones", () => {
    const mk = (n: number) => ({ id: `s${n}`, day_index: n, name: `Sesión ${n}`, focus: [], est_minutes: 50, status: "planned", exercises: [] });
    const base = { id: "p1", name: "Plan", goal: "hypertrophy", created_at: "2026-11-01T00:00:00Z", generator_version: "x", rationale: [], warnings: [], weekly_sets: {}, params: {}, sessions: [mk(1), mk(2)] };
    const { rerender } = render(<MemoryRouter><PlanView plan={{ ...base, status: "archived" } as never} onChanged={() => {}} /></MemoryRouter>);
    expect(screen.queryByRole("button", { name: /Subir/ })).not.toBeInTheDocument();
    rerender(<MemoryRouter><PlanView plan={{ ...base, status: "active" } as never} /></MemoryRouter>);
    expect(screen.queryByRole("button", { name: /Subir/ })).not.toBeInTheDocument();
  });
});

describe("regenerar rutina", () => {
  it("sin rutina activa genera directamente", async () => {
    const go = vi.fn();
    render(<RegenerateButton active={false} busy={false} label="Generar rutina" onConfirm={go} />);
    await userEvent.click(screen.getByRole("button", { name: "Generar rutina" }));
    expect(go).toHaveBeenCalledTimes(1);
  });
  it("con rutina activa pregunta, explica que no se borran los registros y solo regenera al confirmar", async () => {
    const go = vi.fn();
    render(<RegenerateButton active busy={false} label="Regenerar mi rutina" onConfirm={go} />);
    await userEvent.click(screen.getByRole("button", { name: "Regenerar mi rutina" }));
    expect(go).not.toHaveBeenCalled();
    expect(screen.getByText(/Tus registros de entrenamiento no se borran/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(go).not.toHaveBeenCalled();
    expect(screen.queryByText(/no se borran/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Regenerar mi rutina" }));
    await userEvent.click(screen.getByRole("button", { name: "Sí, regenerar" }));
    expect(go).toHaveBeenCalledTimes(1);
  });
});

describe("semana y sesiones plegables", () => {
  const ex = (n: string) => ({ id: `e-${n}`, exercise_id: n, exercise_name: `Ejercicio ${n}`, primary_muscle: "chest", position: 1, role: "main", sets: 3, reps_min: 8, reps_max: 10, rest_seconds: 90, rir_target: 2, justification: null });
  const mk = (n: number, weekday: number) => ({ id: `s${n}`, day_index: n, weekday, name: `Sesión ${n}`, focus: [], est_minutes: 45, status: "planned", exercises: [ex(`R${n}`)] });
  const base = { id: "p1", name: "Plan", goal: "hypertrophy", status: "active", created_at: "2026-11-01T00:00:00Z", generator_version: "x", rationale: [], warnings: [], weekly_sets: {}, params: {}, sessions: [mk(1, 0), mk(2, 2)] };

  it("solo la sesión destacada está abierta; las demás muestran un resumen y se abren al tocar", async () => {
    render(<MemoryRouter><PlanView plan={base as never} highlight={{ id: "s2", label: "Hoy toca" }} /></MemoryRouter>);
    expect(screen.getByText("Ejercicio R2")).toBeInTheDocument();
    expect(screen.queryByText("Ejercicio R1")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ver los 1 ejercicios de Sesión 1" }));
    expect(screen.getByText("Ejercicio R1")).toBeInTheDocument();
    expect(screen.queryByText("Ejercicio R2")).not.toBeInTheDocument();      // se abre una a la vez
  });

  it("la tira de la semana marca descansos y sesiones hechas, y abre la sesión del día tocado", async () => {
    render(<MemoryRouter><PlanView plan={base as never} done={new Set(["s1"])} /></MemoryRouter>);
    expect(screen.getByRole("button", { name: /^Lunes.*: Sesión 1, hecha$/ })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /^Martes.*: descanso$/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Miércoles.*: Sesión 2$/ }));
    expect(screen.getByText("Ejercicio R2")).toBeInTheDocument();
    expect(screen.queryByText("Ejercicio R1")).not.toBeInTheDocument();
  });
});
