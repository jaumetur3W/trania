import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MyTraining, PlanView, ProfileForm } from "./Training";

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
