import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { AuthProvider } from "./auth";
import { surfaceForRole } from "./surface";

const base = { id: "1", gym_id: "g", email: "a@x.com", first_name: "Ana", last_name: "L" };
const users = {
  admin: { ...base, role: "ADMIN", permissions: ["dashboard:read", "members:read"] },
  trainer: { ...base, role: "TRAINER", permissions: ["members:read", "classes:read", "access:scan"] },
  member: { ...base, role: "MEMBER", permissions: ["plans:read", "classes:read", "bookings:self"] },
};
const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));

// Resumen del panel con la forma real: con `[]` el Dashboard fallaba (`recent_activity.length`) cuando la respuesta llegaba
// después de que el test ya hubiera comprobado la navegación, y el error no capturado rompía el test al azar.
const SUMMARY = {
  members_total: 0, members_active: 0, new_members_30d: 0, left_members_30d: 0, active_memberships: 0, expiring_memberships_7d: 0,
  revenue_month_cents: 0, pending_payments_cents: 0, occupancy_now: 0, upcoming_sessions_7d: 0, bookings_upcoming: 0,
  equipment_out_of_order: 0, recent_activity: [],
};

function mount(user: unknown | null) {
  if (user) localStorage.setItem("trania.token", "t");
  vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
    const u = String(url);
    if (u.includes("/auth/me")) return json(user);
    if (u.includes("/dashboard/summary")) return json(SUMMARY);
    return json([]);
  });
  return render(<MemoryRouter><AuthProvider><App /></AuthProvider></MemoryRouter>);
}

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe("superficies", () => {
  it("asigna administradores al panel y clientes/trabajadores a la app", () => {
    expect(surfaceForRole("ADMIN")).toBe("admin");
    expect(surfaceForRole("SUPERADMIN")).toBe("admin");
    expect(surfaceForRole("TRAINER")).toBe("app");
    expect(surfaceForRole("MEMBER")).toBe("app");
  });

  it("el panel de administración va directo al acceso, sin registro", () => {
    vi.stubEnv("VITE_SURFACE", "admin");
    mount(null);
    expect(screen.getByText(/panel de administración/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /crear una cuenta/i })).not.toBeInTheDocument();
  });

  it("el panel rechaza a un socio y apunta a la app", async () => {
    vi.stubEnv("VITE_SURFACE", "admin");
    vi.stubEnv("VITE_APP_URL", "https://app.example.com");
    mount(users.member);
    expect(await screen.findByRole("heading", { name: /app de clientes y trabajadores/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /abrir la app/i })).toHaveAttribute("href", "https://app.example.com");
  });

  it("la app rechaza a un administrador y apunta al panel", async () => {
    vi.stubEnv("VITE_SURFACE", "app");
    mount(users.admin);
    expect(await screen.findByRole("heading", { name: /panel de administración/i })).toBeInTheDocument();
  });

  it("el entrenador usa la app con su navegación de trabajo", async () => {
    vi.stubEnv("VITE_SURFACE", "app");
    mount(users.trainer);
    expect(await screen.findByRole("navigation", { name: /navegación del socio/i })).toBeInTheDocument();
    expect(screen.getAllByText("Clientes").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Acceso").length).toBeGreaterThan(0);
    expect(screen.queryByText("Pagos")).not.toBeInTheDocument();
  });

  it("el administrador sigue viendo el panel completo en la superficie admin", async () => {
    vi.stubEnv("VITE_SURFACE", "admin");
    mount(users.admin);
    expect(await screen.findByRole("navigation", { name: /principal/i })).toBeInTheDocument();
  });
});
