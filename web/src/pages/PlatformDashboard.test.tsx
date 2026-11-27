import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlatformSummary } from "../api";
import Dashboard from "./Dashboard";

let me: Record<string, unknown> = {};
let gymId: string | null = null;
vi.mock("../auth", () => ({ useAuth: () => ({ me, gymId }) }));

const day = (i: number) => new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10);
const series = (values: number[]) => values.map((value, i) => ({ day: day(i), value }));
const SUMMARY: PlatformSummary = {
  generated_at: "2026-11-27T10:00:00Z", days: 30,
  visits: { today: 12, last_7d: 80, last_30d: 300, total: 4321, series: series([0, 3, 9, 12]) },
  users: { total: 57, new_7d: 6, new_30d: 21, active_7d: 18, personal: 30, gym_members: 20, staff: 7, series: series([1, 0, 2, 3]) },
  gyms: { total: 4, new_30d: 1, by_plan: { pro: 2, free: 1, elite: 1 } },
  training: { workouts_total: 640, workouts_7d: 44, workouts_30d: 190, athletes_7d: 15, sets_30d: 3210, routines_active: 33, routines_30d: 9, series: series([5, 6, 0, 9]) },
};
const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } }));

function mockApi(over: { platform?: () => Promise<Response> } = {}) {
  const urls: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
    const u = String(url);
    urls.push(u);
    if (u.includes("/platform/summary")) return (over.platform ?? (() => json(SUMMARY)))();
    if (u.includes("/dashboard/summary")) return json({ members_total: 3, members_active: 2, new_members_30d: 1, left_members_30d: 0, active_memberships: 2, expiring_memberships_7d: 0, revenue_month_cents: 0, pending_payments_cents: 0, occupancy_now: 0, upcoming_sessions_7d: 0, bookings_upcoming: 0, equipment_out_of_order: 0, recent_activity: [] });
    return json([]);
  });
  return urls;
}
const renderPanel = () => render(<MemoryRouter><Dashboard /></MemoryRouter>);
afterEach(() => vi.restoreAllMocks());

describe("Panel: superadmin sin gimnasio elegido", () => {
  const root = { id: "r", role: "SUPERADMIN", gym_id: null, permissions: ["dashboard:read", "gyms:create"] };

  it("muestra las métricas de toda la plataforma: visitas, usuarios, entrenos y gimnasios", async () => {
    me = root; gymId = null;
    const urls = mockApi();
    renderPanel();
    expect(await screen.findByRole("heading", { name: "Panel de la plataforma" })).toBeInTheDocument();
    const resumen = await screen.findByRole("region", { name: "Resumen" });
    expect(within(resumen).getByText("Visitas hoy")).toBeInTheDocument();
    await waitFor(() => expect(within(resumen).getByText("12")).toBeInTheDocument());   // visitas hoy
    expect(within(resumen).getByText("57")).toBeInTheDocument();                                              // usuarios
    expect(within(resumen).getByText("640")).toBeInTheDocument();                                             // entrenos
    expect(within(resumen).getByText("+6 esta semana")).toBeInTheDocument();
    expect(screen.getByText(/Visitas a la web · 24 en 30 días/)).toBeInTheDocument();
    expect(screen.getByText(/Nuevos usuarios · 6 en 30 días/)).toBeInTheDocument();
    expect(screen.getByText(/Entrenos completados · 20 en 30 días/)).toBeInTheDocument();
    expect(screen.getByText(/Total histórico: 4321/)).toBeInTheDocument();
    // a quién sirve y qué planes hay
    expect(screen.getByText("Entrenan por su cuenta")).toBeInTheDocument();
    expect(screen.getByText("Gimnasios por plan")).toBeInTheDocument();
    expect(screen.getByText("Elite")).toBeInTheDocument();
    // no pide el panel de un gimnasio concreto
    expect(urls.some((u) => u.includes("/dashboard/summary"))).toBe(false);
  });

  it("cambiar el periodo vuelve a pedir los datos con ese número de días", async () => {
    me = root; gymId = null;
    const urls = mockApi();
    renderPanel();
    await screen.findByRole("region", { name: "Resumen" });
    await userEvent.click(screen.getByRole("tab", { name: "90 días" }).closest("button") ?? screen.getByText("90 días"));
    await waitFor(() => expect(urls.some((u) => u.includes("/platform/summary?days=90"))).toBe(true));
    expect(urls.some((u) => u.includes("/platform/summary?days=30"))).toBe(true);
  });

  it("si falla la carga lo explica", async () => {
    me = root; gymId = null;
    mockApi({ platform: () => json({ detail: "Permiso insuficiente" }, 403) });
    renderPanel();
    expect(await screen.findByText("Permiso insuficiente")).toBeInTheDocument();
  });

  it("al elegir un gimnasio vuelve el panel de ese gimnasio, no el de la plataforma", async () => {
    me = root; gymId = "g1";
    const urls = mockApi();
    renderPanel();
    expect(await screen.findByRole("heading", { name: "Panel" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Panel de la plataforma" })).not.toBeInTheDocument();
    expect(urls.some((u) => u.includes("/platform/summary"))).toBe(false);
  });

  it("un administrador de gimnasio nunca ve ni pide las métricas de la plataforma", async () => {
    me = { id: "a", role: "ADMIN", gym_id: "g1", permissions: ["dashboard:read"] }; gymId = null;
    const urls = mockApi();
    renderPanel();
    expect(await screen.findByRole("heading", { name: "Panel" })).toBeInTheDocument();
    expect(urls.some((u) => u.includes("/platform/summary"))).toBe(false);
  });
});
