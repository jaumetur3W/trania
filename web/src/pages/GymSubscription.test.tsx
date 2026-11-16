import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GymSubscription from "./GymSubscription";

const refreshMeMock = vi.fn();

vi.mock("../auth", () => ({
  useAuth: () => ({
    gymId: "00000000-0000-0000-0000-000000000001",
    me: {
      id: "u-admin",
      gym_id: "00000000-0000-0000-0000-000000000001",
      email: "admin@olimpo.trania",
      first_name: "Admin",
      last_name: "Olimpo",
      role: "ADMIN",
      permissions: ["gyms:update_own"],
      gym_plan_tier: "free",
    },
    refreshMe: refreshMeMock,
    can: (p: string) => p === "gyms:update_own",
  }),
}));

const mockSubDetail = {
  gym_id: "00000000-0000-0000-0000-000000000001",
  gym_name: "Gym Olimpo",
  plan_tier: "free",
  plan_name: "TranIA FREE",
  plan_status: "active",
  price_cents: 0,
  currency: "EUR",
  billing_period: "month",
  plan_started_at: "2026-11-01T00:00:00Z",
  plan_expires_at: null,
  plan_cancel_at_period_end: false,
  plan_pending_downgrade: null,
  active_members: 12,
  max_members: 50,
  members_quota_reached: false,
  active_trainers: 1,
  max_trainers: 2,
  trainers_quota_reached: false,
  features: ["members", "classes", "access"],
  description: "Gestión básica para gimnasios iniciándose en TranIA.",
  invoices: [
    {
      id: "inv-1",
      gym_id: "00000000-0000-0000-0000-000000000001",
      number: "SAAS-2026-0001",
      plan_tier: "free",
      amount_cents: 0,
      currency: "EUR",
      status: "paid",
      payment_method: "free_tier",
      reference: null,
      period_start: "2026-11-01T00:00:00Z",
      period_end: "2026-12-01T00:00:00Z",
      paid_at: "2026-11-01T00:00:00Z",
      created_at: "2026-11-01T00:00:00Z",
    },
  ],
  history: [
    {
      id: "hist-1",
      gym_id: "00000000-0000-0000-0000-000000000001",
      from_tier: "none",
      to_tier: "free",
      changed_by_user_id: null,
      reason: "initial_creation",
      notes: null,
      created_at: "2026-11-01T00:00:00Z",
    },
  ],
  available_plans: {
    free: {
      tier: "free",
      name: "TranIA FREE",
      price_cents: 0,
      currency: "EUR",
      billing_period: "month",
      max_members: 50,
      max_trainers: 2,
      features: ["members", "classes", "access"],
      description: "Gestión básica.",
    },
    pro: {
      tier: "pro",
      name: "TranIA PRO",
      price_cents: 4900,
      currency: "EUR",
      billing_period: "month",
      max_members: 250,
      max_trainers: 10,
      features: ["members", "classes", "access", "wellness", "explainability"],
      description: "Inteligencia artificial y salud.",
    },
    elite: {
      tier: "elite",
      name: "TranIA ELITE",
      price_cents: 9900,
      currency: "EUR",
      billing_period: "month",
      max_members: null,
      max_trainers: null,
      features: ["members", "classes", "access", "wellness", "explainability", "white_label"],
      description: "White label completo e ilimitado.",
    },
  },
};

const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status }));

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem("trania.token", "t");
  sessionStorage.setItem("trania.gym", "00000000-0000-0000-0000-000000000001");
});
afterEach(() => vi.restoreAllMocks());

describe("GymSubscription", () => {
  it("muestra el plan actual, límites consumidos y permite simular upgrade a PRO", async () => {
    let currentTier = "free";
    const postCalls: { url: string; body: unknown }[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const u = String(url);
      if (u.includes("/subscription/checkout/") && u.includes("/simulate")) {
        currentTier = "pro";
        return json({ status: "success", plan_tier: "pro" });
      }
      if (u.includes("/subscription/checkout") && init?.method === "POST") {
        postCalls.push({ url: u, body: JSON.parse(String(init.body)) });
        return json({
          id: "chk-123",
          checkout_url: "http://localhost:8000/gyms/checkout/chk-123",
          target_tier: "pro",
          amount_cents: 4900,
          currency: "EUR",
          simulated: true,
          status: "pending",
        });
      }
      if (u.includes("/subscription")) {
        return json({
          ...mockSubDetail,
          plan_tier: currentTier,
          plan_name: currentTier === "pro" ? "TranIA PRO" : "TranIA FREE",
          price_cents: currentTier === "pro" ? 4900 : 0,
        });
      }
      return json([]);
    });

    render(
      <MemoryRouter>
        <GymSubscription />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Mi suscripción SaaS/i)).toBeInTheDocument();
    expect(await screen.findByText(/Capacidad y recursos consumidos/i)).toBeInTheDocument();
    expect(screen.getByText(/12 \/ 50/i)).toBeInTheDocument();

    const upgradeBtn = screen.getByRole("button", { name: /Mejorar a PRO/i });
    expect(upgradeBtn).toBeInTheDocument();
    await userEvent.click(upgradeBtn);

    expect(await screen.findByText(/Pasarela de pago de suscripción/i)).toBeInTheDocument();
    expect(screen.getByText(/49.00 EUR \/ mes/i)).toBeInTheDocument();

    const simBtn = screen.getByRole("button", { name: /Simular pago completado/i });
    await userEvent.click(simBtn);

    await waitFor(() => {
      expect(screen.queryByText(/Pasarela de pago de suscripción/i)).not.toBeInTheDocument();
    });
  });
});
