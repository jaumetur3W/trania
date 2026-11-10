import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Body from "./Body";

const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status }));
const summary = { latest: null, height_cm: 180, bmi: 25, waist_hip_ratio: null, est_body_fat_pct: null, weight_change_30d: null,
  weight_trend_per_week: null, goal_feedback: "Registra tu peso al menos 3 veces en 2 semanas para ver tu tendencia.", disclaimer: "Indicadores orientativos." };
const adaptation = { status: "insufficient_data", reasons: [], suggestions: ["Entrena y registra al menos 3 semanas."], confidence: "low", disclaimer: "" };

beforeEach(() => { sessionStorage.clear(); sessionStorage.setItem("trania.token", "t"); });
afterEach(() => vi.restoreAllMocks());

describe("Cuerpo y recuperación", () => {
  it("muestra el aviso orientativo y el resultado del cuestionario con su consejo", async () => {
    const puts: { url: string; body: unknown }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const u = String(url);
      if (init?.method === "PUT") {
        puts.push({ url: u, body: JSON.parse(String(init.body)) });
        return json({ id: "c", checkin_on: "2026-11-09", score: 30, band: "low", factors: ["Has dormido poco (4 h)"], advice: "Hoy es mejor una sesión más ligera." });
      }
      if (u.includes("/me/body-summary")) return json(summary);
      if (u.includes("/me/adaptation")) return json(adaptation);
      return json([]);
    });
    render(<MemoryRouter><Body /></MemoryRouter>);
    expect((await screen.findAllByText(/orientativos/i)).length).toBeGreaterThan(0);
    expect(await screen.findByText(/Aún faltan datos/)).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("Horas de sueño"));
    await userEvent.type(screen.getByLabelText("Horas de sueño"), "4");
    await userEvent.click(screen.getByRole("button", { name: /registrar cómo estoy hoy/i }));
    expect(await screen.findByText("30/100")).toBeInTheDocument();
    expect(screen.getByText("Baja")).toBeInTheDocument();
    expect(screen.getByText(/sesión más ligera/)).toBeInTheDocument();
    expect(puts[0].url).toContain("/me/recovery");
    expect(puts[0].body).toMatchObject({ sleep_hours: 4, energy: 3 });
  });

  it("si falta el perfil deportivo guía a completarlo en vez de fallar", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const u = String(url);
      if (u.includes("/me/body-summary")) return json({ detail: "Completa el perfil deportivo" }, 409);
      if (u.includes("/me/adaptation")) return json(adaptation);
      return json([]);
    });
    render(<MemoryRouter><Body /></MemoryRouter>);
    expect(await screen.findByRole("link", { name: /completar perfil/i })).toBeInTheDocument();
  });
});
