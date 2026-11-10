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

describe("UserOnboardingWizard", () => {
  it("permite a un usuario no afiliado elegir gimnasio, ver tarifas, registrar medidas y perfil deportivo", async () => {
    const gyms = [{ id: "gym-1", name: "Gimnasio Fitness Plus", city: "Madrid" }];
    const plans = [{
      id: "plan-1",
      name: "Cuota Mensual",
      description: "Acceso total",
      price_cents: 3500,
      currency: "EUR",
      duration_days: 30,
      category: "access",
    }];

    let savedMeasurements: any = null;
    let savedSportProfile: any = null;

    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const u = String(url);
      const method = init?.method ?? "GET";

      if (u.includes("/onboarding/gyms") && !u.includes("/plans")) return json(gyms);
      if (u.includes("/onboarding/gyms/gym-1/plans")) return json(plans);
      if (u.includes("/onboarding/join") && method === "POST") {
        return json({ id: "checkout-1", checkout_url: "http://localhost/checkout/dev/checkout-1", simulated: true });
      }
      if (u.includes("/me/checkout/checkout-1/simulate")) {
        currentMe.gym_id = "gym-1";
        currentMe.gym_name = "Gimnasio Fitness Plus";
        return json({ status: "completed" });
      }
      if (u.includes("/me/measurements") && method === "PUT") {
        savedMeasurements = JSON.parse(String(init?.body));
        return json({ id: "meas-1", ...savedMeasurements });
      }
      if (u.includes("/me/sport-profile") && method === "PUT") {
        savedSportProfile = JSON.parse(String(init?.body));
        return json({ id: "prof-1", ...savedSportProfile });
      }
      return json([]);
    });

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

    // Rellena peso y altura
    await userEvent.type(screen.getByLabelText(/peso corporal \(kg\)/i), "75.5");
    await userEvent.type(screen.getByLabelText(/altura \(cm\)/i), "180");
    await userEvent.click(screen.getByRole("button", { name: /guardar medidas y continuar/i }));

    await waitFor(() => {
      expect(savedMeasurements).toMatchObject({ weight_kg: 75.5 });
    });

    // En paso 4: Perfil deportivo
    expect(await screen.findByRole("heading", { name: /4\. Perfil deportivo y objetivos/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /guardar perfil deportivo/i }));

    await waitFor(() => {
      expect(savedSportProfile).toMatchObject({ goal: "hypertrophy" });
    });

    // En paso 5: Resumen
    expect(await screen.findByRole("heading", { name: /¡perfil preparado!/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /¡empezar a entrenar!/i }));

    expect(onComplete).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
