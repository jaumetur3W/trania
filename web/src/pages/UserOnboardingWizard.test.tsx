import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, afterEach } from "vitest";
import UserOnboardingWizard from "./UserOnboardingWizard";

const mockMe = {
  id: "user-1",
  first_name: "Lucía",
  last_name: "Fernández",
  email: "lucia@example.com",
  role: "MEMBER" as const,
  gym_id: null as string | null,
  gym_name: null as string | null,
  gym_plan_features: undefined as string[] | undefined,
  permissions: [],
  has_photo: false,
};

let currentMe = { ...mockMe };

vi.mock("../auth", () => ({
  useAuth: () => ({
    me: currentMe,
    refreshMe: async () => {},
  }),
}));

function json(b: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(b), {
    status,
    headers: { "Content-Type": "application/json" },
  }));
}

afterEach(() => {
  vi.restoreAllMocks();
  currentMe = { ...mockMe };
});

const PRO = ["members", "exercises", "basic_training", "intelligence", "tracking", "explainability", "wellness"];
const FREE = ["members", "scheduling", "classes", "billing", "qr", "exercises", "basic_training"];

/** Simula la API; `calls` registra "MÉTODO ruta" en orden para comprobar la secuencia de guardado. */
function mockApi(calls: string[], opts: { generate?: () => Promise<Response> } = {}) {
  const gyms = [{ id: "gym-1", name: "Gimnasio Fitness Plus", city: "Madrid" }];
  const plans = [{ id: "plan-1", name: "Cuota Mensual", description: "Acceso total", price_cents: 3500, currency: "EUR", duration_days: 30, category: "access" }];
  const bodies: Record<string, any> = {};
  vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
    const u = String(url);
    const method = init?.method ?? "GET";
    if (method !== "GET") calls.push(`${method} ${u.replace(/^.*\/(?=me\/|onboarding\/)/, "")}`);
    if (u.includes("/onboarding/gyms") && !u.includes("/plans")) return json(gyms);
    if (u.includes("/onboarding/gyms/gym-1/plans")) return json(plans);
    if (u.includes("/onboarding/join") && method === "POST") {
      return json({ id: "checkout-1", checkout_url: "http://localhost/checkout/dev/checkout-1", simulated: true });
    }
    if (u.includes("/me/checkout/checkout-1/simulate")) {
      currentMe.gym_id = "gym-1";
      currentMe.gym_name = "Gimnasio Fitness Plus";
      currentMe.gym_plan_features = PRO;
      return json({ status: "completed" });
    }
    if (u.includes("/me/measurements") && method === "PUT") { bodies.measurements = JSON.parse(String(init?.body)); return json({ id: "meas-1", ...bodies.measurements }); }
    if (u.includes("/me/sport-profile") && method === "PUT") { bodies.profile = JSON.parse(String(init?.body)); return json({ id: "prof-1", ...bodies.profile }); }
    if (u.includes("/me/workout-plans/generate") && method === "POST") {
      return opts.generate ? opts.generate() : json({ id: "wp-1", name: "Rutina de hipertrofia · 3 días" }, 201);
    }
    return json([]);
  });
  return bodies;
}

async function reachMeasurements() {
  await userEvent.click(screen.getByRole("button", { name: /siguiente: foto de perfil/i }));
  await userEvent.click(await screen.findByRole("button", { name: /siguiente: mediciones corporales/i }));
  expect(await screen.findByRole("heading", { name: /3\. Mediciones corporales iniciales/i })).toBeInTheDocument();
}

describe("UserOnboardingWizard", () => {
  it("permite a un usuario no afiliado elegir gimnasio, ver tarifas, registrar medidas y perfil deportivo", async () => {
    const calls: string[] = [];
    const bodies = mockApi(calls);

    const onClose = vi.fn();
    const onComplete = vi.fn();

    render(<UserOnboardingWizard onClose={onClose} onComplete={onComplete} />);

    // Diálogo abierto
    expect(await screen.findByRole("heading", { name: /asistente de configuración de perfil/i })).toBeInTheDocument();
    expect(screen.getByText(/1\. Tu membresía y gimnasio/i)).toBeInTheDocument();

    // Ve el gimnasio y pulsa "Ver tarifas"
    expect(await screen.findByText("Gimnasio Fitness Plus")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /ver tarifas/i }));

    // Ve las tarifas disponibles y pulsa "Elegir y pagar"
    expect(await screen.findByText("Cuota Mensual")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /elegir y pagar/i }));

    // Simula el pago de prueba
    expect(await screen.findByRole("button", { name: /confirmar pago de prueba/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /confirmar pago de prueba/i }));

    // Avanza al paso 2: Foto
    await userEvent.click(screen.getByRole("button", { name: /siguiente: foto de perfil/i }));
    expect(await screen.findByRole("heading", { name: /2\. Tu foto de perfil/i })).toBeInTheDocument();

    // Avanza al paso 3: Mediciones corporales
    await userEvent.click(screen.getByRole("button", { name: /siguiente: mediciones corporales/i }));
    expect(await screen.findByRole("heading", { name: /3\. Mediciones corporales iniciales/i })).toBeInTheDocument();

    // Rellena peso y altura: en este paso aún NO se llama a la API (el servidor exige antes el perfil + consentimiento)
    await userEvent.type(screen.getByLabelText(/peso corporal \(kg\)/i), "75.5");
    await userEvent.type(screen.getByLabelText(/altura \(cm\)/i), "180");
    await userEvent.click(screen.getByRole("button", { name: /^continuar$/i }));
    expect(calls.some((c) => c.includes("/me/measurements"))).toBe(false);

    // En paso 4: Perfil deportivo
    expect(await screen.findByRole("heading", { name: /4\. Perfil deportivo y objetivos/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /guardar perfil deportivo/i }));

    await waitFor(() => expect(bodies.measurements).toMatchObject({ weight_kg: 75.5 }));
    expect(bodies.profile).toMatchObject({ goal: "hypertrophy", height_cm: 180, weight_kg: 75.5, health_data_consent: true });
    // Orden obligatorio: primero el perfil (crea el consentimiento), después las medidas
    const put = calls.filter((c) => c.startsWith("PUT"));
    expect(put).toEqual(["PUT me/sport-profile", "PUT me/measurements"]);

    // En paso 5: Resumen
    expect(await screen.findByRole("heading", { name: /¡perfil preparado!/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /¡empezar a entrenar!/i }));

    expect(onComplete).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("en el resumen genera la primera rutina con el perfil guardado", async () => {
    currentMe = { ...mockMe, gym_id: "gym-1", gym_name: "Gimnasio Fitness Plus", gym_plan_features: PRO };
    const calls: string[] = [];
    mockApi(calls);
    render(<UserOnboardingWizard onClose={vi.fn()} onComplete={vi.fn()} />);

    await reachMeasurements();
    await userEvent.click(screen.getByRole("button", { name: /omitir mediciones/i }));
    await userEvent.click(await screen.findByRole("button", { name: /guardar perfil deportivo/i }));
    expect(calls.filter((c) => c.includes("measurements"))).toEqual([]);   // sin medidas recogidas, no se envían

    await userEvent.click(await screen.findByRole("button", { name: /generar mi primera rutina/i }));
    expect(await screen.findByText(/rutina de hipertrofia · 3 días/i)).toBeInTheDocument();
    expect(calls).toContain("POST me/workout-plans/generate");
  });

  it("si el servidor no puede generar la rutina muestra el motivo en el resumen", async () => {
    currentMe = { ...mockMe, gym_id: "gym-1", gym_name: "Gimnasio Fitness Plus", gym_plan_features: PRO };
    mockApi([], { generate: () => json({ detail: "No se pudo generar ninguna rutina con el material y las limitaciones indicados" }, 422) });
    render(<UserOnboardingWizard onClose={vi.fn()} onComplete={vi.fn()} />);

    await reachMeasurements();
    await userEvent.click(screen.getByRole("button", { name: /omitir mediciones/i }));
    await userEvent.click(await screen.findByRole("button", { name: /guardar perfil deportivo/i }));
    await userEvent.click(await screen.findByRole("button", { name: /generar mi primera rutina/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/no se pudo generar ninguna rutina/i);
    expect(screen.getByRole("button", { name: /generar mi primera rutina/i })).toBeEnabled();   // se puede reintentar
  });

  it("con un plan sin Wellness ni Inteligencia explica qué no está incluido y no llama a la API", async () => {
    currentMe = { ...mockMe, gym_id: "gym-1", gym_name: "Gimnasio Fitness Plus", gym_plan_features: FREE };
    const calls: string[] = [];
    mockApi(calls);
    render(<UserOnboardingWizard onClose={vi.fn()} onComplete={vi.fn()} />);

    await reachMeasurements();
    expect(screen.getByText(/no incluye el seguimiento de medidas corporales/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/peso corporal/i)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /omitir mediciones/i }));

    expect(await screen.findByText(/no incluye el perfil deportivo ni las rutinas/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /guardar perfil deportivo/i })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /omitir este paso/i }));

    expect(await screen.findByRole("heading", { name: /¡perfil preparado!/i })).toBeInTheDocument();
    expect(screen.getAllByText(/no incluido en tu plan/i)).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /generar mi primera rutina/i })).not.toBeInTheDocument();
    expect(calls.filter((c) => c.startsWith("PUT") || c.includes("generate"))).toEqual([]);
  });
});
