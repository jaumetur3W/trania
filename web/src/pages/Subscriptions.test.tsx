import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CheckoutResult, DevCheckout, MemberSubscriptions } from "./Subscriptions";

vi.mock("../auth", () => ({ useAuth: () => ({ refreshMe: async () => {} }) }));

const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status }));
const plan = { id: "p1", name: "Mensual", description: null, price_cents: 3000, currency: "EUR", duration_days: 30, is_active: true, category: "access" };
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
});
