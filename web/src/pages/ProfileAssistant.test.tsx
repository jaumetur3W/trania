import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemberProfile, isProfileComplete } from "./MemberViews";

const h = vi.hoisted(() => ({ me: { id: "u1", email: "yo@trania.app", first_name: "Ana", last_name: "López", role: "MEMBER", gym_id: "g1", gym_name: "Espacio personal", gym_plan_tier: "personal", account_type: "personal", gym_plan_features: [], has_photo: false } }));
vi.mock("../auth", () => ({ useAuth: () => ({ me: h.me, login: vi.fn(), logout: vi.fn(), refreshMe: vi.fn(), can: () => false }) }));

const serve = (measurements: unknown[]) => vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
  const path = new URL(String(url), "http://x").pathname;
  const ok = (b: unknown) => Promise.resolve(new Response(JSON.stringify(b), { status: 200 }));
  if (path === "/me/measurements") return ok(measurements);
  if (path === "/me/member") return ok({ id: "m1", first_name: "Ana", last_name: "López", joined_at: "2026-01-01" });
  return Promise.resolve(new Response(JSON.stringify({ detail: "no" }), { status: 404 }));
});
afterEach(() => { vi.restoreAllMocks(); h.me.first_name = "Ana"; });

describe("sugerencia del asistente guiado", () => {
  it("isProfileComplete exige nombre, apellidos y al menos un peso", () => {
    const w = [{ weight_kg: 80 }];
    expect(isProfileComplete({ first_name: "Ana", last_name: "López" }, w)).toBe(true);
    expect(isProfileComplete({ first_name: "Ana", last_name: "López" }, [])).toBe(false);
    expect(isProfileComplete({ first_name: "Ana", last_name: "López" }, [{ weight_kg: null }])).toBe(false); // solo perímetros
    expect(isProfileComplete({ first_name: "Ana", last_name: " " }, w)).toBe(false);
    expect(isProfileComplete(null, w)).toBe(false);
  });

  it("sin ningún peso registrado el perfil sugiere el asistente", async () => {
    serve([]);
    render(<MemoryRouter><MemberProfile /></MemoryRouter>);
    expect(await screen.findByText("Asistente de configuración guiada")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Abrir asistente guiado" })).toBeInTheDocument();
  });

  it("con nombre y peso registrados ya no aparece la sugerencia", async () => {
    serve([{ id: "x", measured_on: "2026-11-20", weight_kg: 80.2 }]);
    render(<MemoryRouter><MemberProfile /></MemoryRouter>);
    expect(await screen.findByText("Datos de la cuenta")).toBeInTheDocument();
    expect(screen.queryByText("Asistente de configuración guiada")).not.toBeInTheDocument();
  });
});
