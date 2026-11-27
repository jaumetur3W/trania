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
const renderApp = (initialEntries = ["/"]) => render(<MemoryRouter initialEntries={initialEntries}><AuthProvider><App /></AuthProvider></MemoryRouter>);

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
  await userEvent.click(screen.getByRole("button", { name: /iniciar sesión/i }));
  await userEvent.type(screen.getByLabelText(/email/i), "a@x.com");
  await userEvent.type(screen.getByLabelText(/contraseña/i), "secreto-secreto");
  await userEvent.click(screen.getByRole("button", { name: /entrar/i }));
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe("App", () => {
  it("muestra la portada pública sin sesión y permite abrir el login", async () => {
    renderApp();
    expect(screen.getByRole("heading", { level: 1, name: /un plan de entrenamiento que te explica cada decisión/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /ver el panel por dentro/i }));
    expect(screen.getByRole("region", { name: /vista previa de la aplicación/i })).toHaveTextContent("datos de ejemplo");
    await userEvent.click(screen.getByRole("button", { name: /iniciar sesión para continuar/i }));
    expect(screen.getByRole("form", { name: /iniciar sesión/i })).toBeInTheDocument();
  });

  it("muestra credenciales temporales de superusuario y permite rellenarlas en desarrollo", async () => {
    vi.stubEnv("VITE_DEV_SUPERADMIN_PASSWORD", "clave-local-de-prueba");
    renderApp();
    await userEvent.click(screen.getByRole("button", { name: /iniciar sesión/i }));
    expect(screen.getByRole("complementary", { name: /acceso temporal de desarrollo/i }))
      .toHaveTextContent("admin@trania.local");
    expect(screen.getByRole("complementary", { name: /acceso temporal de desarrollo/i }))
      .toHaveTextContent("clave-local-de-prueba");
    await userEvent.click(screen.getByRole("button", { name: /usar este acceso/i }));
    expect(screen.getByLabelText(/email/i)).toHaveValue("admin@trania.local");
    expect(screen.getByLabelText(/contraseña/i)).toHaveValue("clave-local-de-prueba");
  });

  it("permite crear gimnasio con identificador automático y equipamiento opcional", async () => {
    const superadmin = { ...base, gym_id: null, role: "SUPERADMIN", permissions: ["gyms:create"] };
    sessionStorage.setItem("trania.token", "existing-token");
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const u = String(url);
      if (u.includes("/auth/me")) return json(superadmin);
      if (u.endsWith("/gyms") && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        expect(body).toMatchObject({ name: "Gimnasio Ágora", additional_rooms: 2, pulleys: 3, benches: 1 });
        expect(body).not.toHaveProperty("slug");
        return json({ id: "gym-1", name: body.name, slug: "gimnas-agora", is_active: true, city: null });
      }
      if (u.endsWith("/gyms")) return json([]);
      return json([]);
    });
    renderApp(["/gyms"]);
    await userEvent.click(await screen.findByRole("button", { name: /nuevo gimnasio/i }));
    await userEvent.type(screen.getByLabelText("Nombre"), "Gimnasio Ágora");
    expect(screen.getByText(/identificador se generará automáticamente/i)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Salas adicionales"), "2");
    await userEvent.type(screen.getByLabelText("Poleas"), "3");
    await userEvent.type(screen.getByLabelText("Bancos"), "1");
    await userEvent.click(screen.getByRole("button", { name: /guardar/i }));
  });

  it("permite editar el nombre del gimnasio desde el lápiz", async () => {
    const superadmin = { ...base, gym_id: null, role: "SUPERADMIN", permissions: ["gyms:create"] };
    sessionStorage.setItem("trania.token", "existing-token");
    let updateAttempt = 0;
    let gymName = "Centro Uno";
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const u = String(url);
      if (u.includes("/auth/me")) return json(superadmin);
      if (u.endsWith("/gyms") && init?.method !== "PATCH") return json([
        { id: "gym-1", name: gymName, slug: "centro-uno", is_active: true, city: null },
      ]);
      if (u.endsWith("/gyms/gym-1") && init?.method === "PATCH") {
        updateAttempt += 1;
        const body = JSON.parse(String(init.body));
        expect(body).toEqual({ name: "Centro Nuevo" });
        return updateAttempt === 1 ? json({ detail: "Ya existe un gimnasio con ese nombre" }, 409)
          : (gymName = body.name, json({ id: "gym-1", ...body, slug: "centro-uno", is_active: true, city: null }));
      }
      return json([]);
    });
    renderApp(["/gyms"]);
    await userEvent.click(await screen.findByRole("button", { name: /editar nombre de centro uno/i }));
    const input = screen.getByLabelText("Nombre");
    await userEvent.clear(input);
    await userEvent.type(input, "Centro Nuevo");
    await userEvent.click(screen.getByRole("button", { name: /guardar/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/ya existe un gimnasio/i);
    await userEvent.click(screen.getByRole("button", { name: /guardar/i }));
    expect(await screen.findByText("Centro Nuevo")).toBeInTheDocument();
  });

  it("filtra el material por nombre, tipo y sala de forma combinada", async () => {
    const adminWithFacilities = { ...admin, permissions: ["facilities:manage", "equipment:manage"] };
    sessionStorage.setItem("trania.token", "existing-token");
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const u = String(url);
      if (u.includes("/auth/me")) return json(adminWithFacilities);
      if (u.includes("/rooms")) return json([
        { id: "room-a", name: "Sala principal", capacity: 20 },
        { id: "room-b", name: "Sala fuerza", capacity: 15 },
      ]);
      if (u.includes("/equipment")) return json([
        { id: "item-a", name: "Prensa", category: "machine", status: "available", room_id: "room-a" },
        { id: "item-b", name: "Polea alta", category: "pulley", status: "available", room_id: "room-b" },
        { id: "item-c", name: "Prensa compacta", category: "machine", status: "available", room_id: "room-b" },
      ]);
      return json([]);
    });
    renderApp(["/facilities"]);
    expect(await screen.findByText("Polea alta")).toBeInTheDocument();

    await userEvent.type(screen.getByRole("searchbox", { name: /filtrar material por nombre/i }), "prensa");
    expect(screen.getByText("Prensa")).toBeInTheDocument();
    expect(screen.getByText("Prensa compacta")).toBeInTheDocument();
    expect(screen.queryByText("Polea alta")).not.toBeInTheDocument();

    await userEvent.selectOptions(screen.getByRole("combobox", { name: /filtrar material por tipo/i }), "machine");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: /filtrar material por sala/i }), "room-b");
    expect(screen.getByText("Prensa compacta")).toBeInTheDocument();
    expect(screen.queryByText("Prensa", { selector: "strong" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /limpiar filtros/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /limpiar filtros/i }));
    expect(screen.getByText("Polea alta")).toBeInTheDocument();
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
    expect(screen.getByRole("navigation", { name: /del socio/i })).toHaveTextContent("Progreso");
    expect(screen.queryByText("Socios activos")).not.toBeInTheDocument();
  });

  it("socio con baja programada conserva su membresía vigente en el resumen", async () => {
    sessionStorage.setItem("trania.token", "existing-token");
    const membership = { id: "m1", member_id: "member1", plan_id: "p1", category: "access", start_date: "2026-11-10", end_date: "2026-12-09", status: "cancelling", cancel_at_period_end: true, price_cents: 3000, currency: "EUR" };
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const u = String(url);
      if (u.includes("/auth/me")) return json(member);
      if (u.includes("/me/memberships")) return json([membership]);
      if (u.includes("/plans")) return json([{ id: "p1", name: "Mensual", price_cents: 3000, currency: "EUR", duration_days: 30, is_active: true, category: "access" }]);
      return json([]);
    });
    renderApp();
    expect(await screen.findByText(/baja programada/i)).toBeInTheDocument();
    expect(screen.queryByText(/asistente de configuración de perfil/i)).not.toBeInTheDocument();
  });

  it("muestra error con credenciales inválidas", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => json({ detail: "Credenciales no válidas" }, 401));
    renderApp();
    await login();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/incorrectos/i));
  });
});
