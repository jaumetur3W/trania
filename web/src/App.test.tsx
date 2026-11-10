import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { AuthProvider } from "./auth";

const base = { id: "1", gym_id: "g", email: "a@x.com", first_name: "Ana", last_name: "L" };
const admin = { ...base, role: "ADMIN", permissions: ["dashboard:read", "members:read"] };
const member = { ...base, role: "MEMBER", permissions: ["plans:read", "classes:read", "bookings:self"] };
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
const renderApp = () => render(<MemoryRouter><AuthProvider><App /></AuthProvider></MemoryRouter>);

function mockApi(user: unknown) {
  return vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
    const u = String(url);
    if (u.includes("/auth/login")) return json({ access_token: "t" });
    if (u.includes("/auth/me")) return json(user);
    if (u.includes("/dashboard/summary")) return json({ members_total: 7, members_active: 5, new_members_30d: 1, left_members_30d: 0, active_memberships: 4, expiring_memberships_7d: 2, revenue_month_cents: 12345, pending_payments_cents: 0, occupancy_now: 3, upcoming_sessions_7d: 0, bookings_upcoming: 0, equipment_out_of_order: 0, recent_activity: [] });
    if (u.includes("/dashboard/trends")) return json([{ month: "2026-10", revenue_cents: 100, new_members: 1 }]);
    return json([]);
  });
}
async function login() {
  await userEvent.type(screen.getByLabelText(/email/i), "a@x.com");
  await userEvent.type(screen.getByLabelText(/contraseña/i), "secreto-secreto");
  await userEvent.click(screen.getByRole("button", { name: /entrar/i }));
}

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("App", () => {
  it("muestra el login sin sesión", () => {
    renderApp();
    expect(screen.getByRole("form", { name: /iniciar sesión/i })).toBeInTheDocument();
  });

  it("admin: login y panel con KPIs y navegación según permisos", async () => {
    mockApi(admin);
    renderApp();
    await login();
    expect(await screen.findByText("Socios activos")).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText(/2 membresía\(s\) vencen/)).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Principal" });
    expect(nav).toHaveTextContent("Socios");
    expect(nav).not.toHaveTextContent("Gimnasios");   // sin permiso gyms:create
    expect(nav).not.toHaveTextContent("Pagos");
  });

  it("socio: ve la vista móvil del socio, no el panel", async () => {
    mockApi(member);
    renderApp();
    await login();
    expect(await screen.findByText(/hola, ana/i)).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: /del socio/i })).toHaveTextContent("Clases");
    expect(screen.queryByText("Socios activos")).not.toBeInTheDocument();
  });

  it("muestra error con credenciales inválidas", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => json({ detail: "Credenciales no válidas" }, 401));
    renderApp();
    await login();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/incorrectos/i));
  });
});
