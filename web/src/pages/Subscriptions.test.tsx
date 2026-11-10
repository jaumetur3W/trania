import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CheckoutResult, DevCheckout, MemberSubscriptions } from "./Subscriptions";

vi.mock("../auth", () => ({ useAuth: () => ({ refreshMe: async () => {} }) }));

const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status }));
const plan = { id: "p1", name: "Mensual", description: null, price_cents: 3000, currency: "EUR", duration_days: 30, is_active: true, category: "access" };
const pack = { ...plan, id: "p3", name: "Pack trimestral", price_cents: 8100, duration_days: 90 };
const checkout = { id: "c1", status: "open", provider: "dev", checkout_url: "http://localhost:5173/checkout/dev/c1", plan_id: "p1", amount_cents: 3000, currency: "EUR", simulated: true };

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("Suscripciones", () => {
  it("lista tarifas, inicia la compra y navega a la pantalla de pago simulado", async () => {
    const calls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const u = String(url); calls.push(`${init?.method ?? "GET"} ${u.replace(/^https?:\/\/[^/]+/, "")}`);
      if (u.includes("/me/memberships")) return json([]);
      if (u.includes("/plans")) return json([plan, { ...plan, id: "free", price_cents: 0, name: "Prueba" }]);
      if (u.endsWith("/me/checkout")) return json(checkout, 201);
      return json(checkout);
    });
    render(<MemoryRouter initialEntries={["/subscriptions"]}><Routes>
      <Route path="/subscriptions" element={<MemberSubscriptions />} />
      <Route path="/checkout/dev/:id" element={<DevCheckout />} />
    </Routes></MemoryRouter>);
    expect(await screen.findByText("Mensual")).toBeInTheDocument();
    expect(screen.queryByText("Prueba")).not.toBeInTheDocument();           // las gratuitas no se compran online
    await userEvent.click(screen.getByRole("button", { name: /contratar online/i }));
    expect(await screen.findByText(/modo de pruebas/i)).toBeInTheDocument();
    expect(calls.some((c) => c.startsWith("POST") && c.includes("/me/checkout"))).toBe(true);
  });

  it("el resultado confirma una compra completada", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => json({ ...checkout, status: "completed" }));
    render(<MemoryRouter initialEntries={["/checkout/result?checkout=c1"]}><Routes><Route path="/checkout/result" element={<CheckoutResult />} /></Routes></MemoryRouter>);
    expect(await screen.findByText(/pago confirmado/i)).toBeInTheDocument();
  });

  it("el resultado de un pago cancelado nunca dice que está activo", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => json({ ...checkout, status: "open" }));
    render(<MemoryRouter initialEntries={["/checkout/result?checkout=c1&cancelled=1"]}><Routes><Route path="/checkout/result" element={<CheckoutResult />} /></Routes></MemoryRouter>);
    expect(await screen.findByText(/no se ha completado/i)).toBeInTheDocument();
    expect(screen.queryByText(/pago confirmado/i)).not.toBeInTheDocument();
  });

  it("muestra el ahorro del pack frente al precio mensual y permite programar la baja", async () => {
    const calls: string[] = [];
    const membership = { id: "m1", member_id: "member1", plan_id: "p1", category: "access", start_date: "2026-11-10", end_date: "2026-12-09", status: "active", cancel_at_period_end: false, price_cents: 3000, currency: "EUR" };
    let cancellationScheduled = false;
    vi.stubGlobal("confirm", vi.fn(() => true));
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const u = String(url); calls.push(`${init?.method ?? "GET"} ${u.replace(/^https?:\/\/[^/]+/, "")}`);
      if (u.endsWith("/cancel")) { cancellationScheduled = true; return json({ ...membership, cancel_at_period_end: true, status: "cancelling" }); }
      if (u.includes("/me/memberships")) return json([cancellationScheduled ? { ...membership, cancel_at_period_end: true, status: "cancelling" } : membership]);
      if (u.includes("/plans")) return json([plan, pack]);
      return json({ ...membership, cancel_at_period_end: true, status: "cancelling" });
    });
    render(<MemoryRouter initialEntries={["/subscriptions"]}><Routes><Route path="/subscriptions" element={<MemberSubscriptions />} /></Routes></MemoryRouter>);
    expect(await screen.findByText(/ahorras/i)).toHaveTextContent("9,00");
    await userEvent.click(await screen.findByRole("button", { name: /darse de baja/i }));
    expect(calls.some((call) => call === "POST /me/memberships/m1/cancel")).toBe(true);
    expect(await screen.findByText("Baja programada")).toBeInTheDocument();
  });

  it("permite deshacer una baja pendiente", async () => {
    const calls: string[] = [];
    const membership = { id: "m1", member_id: "member1", plan_id: "p1", category: "access", start_date: "2026-11-10", end_date: "2026-12-09", status: "cancelling", cancel_at_period_end: true, price_cents: 3000, currency: "EUR" };
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const u = String(url); calls.push(`${init?.method ?? "GET"} ${u.replace(/^https?:\/\/[^/]+/, "")}`);
      if (u.includes("/me/memberships")) return json([membership]);
      if (u.includes("/plans")) return json([plan]);
      return json({ ...membership, cancel_at_period_end: false, status: "active" });
    });
    render(<MemoryRouter initialEntries={["/subscriptions"]}><Routes><Route path="/subscriptions" element={<MemberSubscriptions />} /></Routes></MemoryRouter>);
    await userEvent.click(await screen.findByRole("button", { name: /deshacer baja/i }));
    expect(calls.some((call) => call === "POST /me/memberships/m1/resume")).toBe(true);
  });
});
