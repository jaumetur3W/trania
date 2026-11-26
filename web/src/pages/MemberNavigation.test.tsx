import { render, screen, fireEvent, within } from "@testing-library/react";
import { BrowserRouter, MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { SegmentedNav } from "../ui/SegmentedNav";
import ProgressPage from "./Progress";
import { MyTraining } from "./Training";
import { MemberProfile, MemberHome } from "./MemberViews";

// Mock auth & session
vi.mock("../auth", () => ({
  useAuth: () => ({
    me: {
      id: "u1",
      email: "socio@trania.app",
      first_name: "Ana",
      last_name: "López",
      role: "MEMBER",
      gym_id: "g1",
      gym_name: "Gimnasio Olimpo",
      gym_plan_tier: "pro",
      gym_plan_features: ["wellness", "explainability", "customization"],
      has_photo: false,
    },
    logout: vi.fn(),
    refreshMe: vi.fn(),
    can: () => false,
  }),
}));

// Mock hooks (useApi)
vi.mock("../hooks", () => ({
  useApi: (url: string | null) => {
    if (!url) return { data: null, loading: false, error: null, reload: vi.fn() };
    if (url.includes("/records")) {
      return {
        data: [{ exercise_id: "e1", exercise_name: "Sentadilla", kind: "max_weight", value: 120, achieved_at: "2026-11-10" }],
        loading: false,
        error: null,
        reload: vi.fn(),
      };
    }
    if (url.includes("/recommendations")) return { data: [], loading: false, error: null, reload: vi.fn() };
    if (url.includes("/workouts/current")) return { data: null, loading: false, error: null, reload: vi.fn() };
    if (url.includes("/workouts")) return { data: [], loading: false, error: null, reload: vi.fn() };
    if (url.includes("/workout-plans")) return { data: [], loading: false, error: null, reload: vi.fn() };
    if (url.includes("/sport-profile")) {
      return {
        data: {
          goal: "hypertrophy",
          experience_level: "intermediate",
          days_per_week: 4,
          session_minutes: 60,
          equipment: ["barbell", "dumbbell"],
          limitations: [],
          height_cm: 170,
          weight_kg: 68,
        },
        loading: false,
        error: null,
        reload: vi.fn(),
      };
    }
    if (url.includes("/body-summary")) {
      return {
        data: {
          latest: { weight_kg: 68, waist_cm: 75, hip_cm: 95, neck_cm: 36, body_fat_pct: 18 },
          height_cm: 170,
          bmi: 23.5,
          waist_hip_ratio: 0.79,
          est_body_fat_pct: 18.2,
          weight_change_30d: -1.2,
          goal_feedback: "Progresando según lo previsto",
          disclaimer: "Indicadores orientativos",
        },
        loading: false,
        error: null,
        reload: vi.fn(),
      };
    }
    if (url.includes("/measurements")) {
      return {
        data: [{ id: "m1", measured_on: "2026-11-10", weight_kg: 68, waist_cm: 75, hip_cm: 95, neck_cm: 36, body_fat_pct: 18 }],
        loading: false,
        error: null,
        reload: vi.fn(),
      };
    }
    if (url.includes("/adaptation")) {
      return {
        data: { status: "adapting", reasons: ["Cargas asimiladas"], suggestions: ["Mantener volumen"], confidence: "alta", disclaimer: "Orientativo" },
        loading: false,
        error: null,
        reload: vi.fn(),
      };
    }
    if (url.includes("/memberships")) {
      return {
        data: [{ id: "mb1", plan_id: "p1", category: "access", start_date: "2026-11-01", end_date: "2026-12-01", status: "active" }],
        loading: false,
        error: null,
        reload: vi.fn(),
      };
    }
    if (url.includes("/plans")) {
      return {
        data: [{ id: "p1", name: "Mensualidad Completa", category: "access", price_cents: 3999, currency: "EUR", duration_days: 30 }],
        loading: false,
        error: null,
        reload: vi.fn(),
      };
    }
    if (url.includes("/member")) {
      return {
        data: { id: "m1", first_name: "Ana", last_name: "López", email: "socio@trania.app", joined_at: "2026-01-15", status: "active" },
        loading: false,
        error: null,
        reload: vi.fn(),
      };
    }
    if (url.includes("/qr")) return { data: { access_code: "TRN-9988" }, loading: false, error: null, reload: vi.fn() };
    if (url.includes("/bookings")) return { data: [], loading: false, error: null, reload: vi.fn() };
    if (url.includes("/exercises")) return { data: [], loading: false, error: null, reload: vi.fn() };
    if (url.includes("/schedules")) return { data: [], loading: false, error: null, reload: vi.fn() };
    if (url.includes("/classes")) return { data: [], loading: false, error: null, reload: vi.fn() };
    return { data: null, loading: false, error: null, reload: vi.fn() };
  },
}));

describe("Reorganización de la Navegación y Responsive Web del Socio", () => {
  it("SegmentedNav renderiza las pestañas con accesibilidad y permite conmutar", () => {
    const onChange = vi.fn();
    render(
      <SegmentedNav
        items={[
          { key: "one", label: "Pestaña Uno", icon: "activity" },
          { key: "two", label: "Pestaña Dos", icon: "dumbbell" },
        ]}
        activeKey="one"
        onChange={onChange}
        ariaLabel="Prueba pestañas"
      />
    );

    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(2);
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(tabs[1]).toHaveAttribute("aria-selected", "false");

    fireEvent.click(tabs[1]);
    expect(onChange).toHaveBeenCalledWith("two");
  });

  it("MemberHome renderiza accesos directos únicos sin destinos duplicados y el código QR", () => {
    render(
      <MemoryRouter>
        <MemberHome />
      </MemoryRouter>
    );

    expect(screen.getByText("Hola, Ana")).toBeInTheDocument();
    const quickGrid = screen.getByLabelText("Accesos directos del socio");
    const links = within(quickGrid).getAllByRole("link");
    expect(links).toHaveLength(4);
    const hrefs = links.map((l) => l.getAttribute("href"));
    expect(new Set(hrefs).size).toBe(4);
    expect(within(quickGrid).getByRole("link", { name: /clases/i })).toHaveAttribute("href", "/training?tab=classes");
    expect(within(quickGrid).getByRole("link", { name: /medidas/i })).toHaveAttribute("href", "/progress?tab=body");
    expect(within(quickGrid).getByRole("link", { name: /recuperación/i })).toHaveAttribute("href", "/progress?tab=recovery");
    expect(within(quickGrid).getByRole("link", { name: /ejercicios/i })).toHaveAttribute("href", "/training?tab=catalog");
    // El código de acceso no se muestra si no se pulsa sobre el QR
    expect(screen.queryByText("TRN-9988")).not.toBeInTheDocument();

    // Al pulsar sobre el código QR, se abre el modal y se muestra el código de acceso
    const qrButton = screen.getByRole("button", { name: /tu código qr de acceso/i });
    fireEvent.click(qrButton);
    expect(screen.getByText("TRN-9988")).toBeInTheDocument();
  });

  it("ProgressPage abre directamente la subpestaña indicada en ?tab=recovery", () => {
    render(
      <MemoryRouter initialEntries={["/progress?tab=recovery"]}>
        <ProgressPage />
      </MemoryRouter>
    );
    expect(screen.getByRole("tab", { name: /recuperación y wellness/i })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Cuestionario de recuperación de hoy")).toBeInTheDocument();
  });

  it("MyTraining organiza la pantalla en 3 sub-apartados (Mi rutina, Clases, Catálogo)", () => {
    render(
      <MemoryRouter>
        <MyTraining />
      </MemoryRouter>
    );

    expect(screen.getByRole("tab", { name: /mi rutina/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /clases y actividades/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /catálogo de ejercicios/i })).toBeInTheDocument();
  });

  it("ProgressPage organiza la pantalla en 3 sub-apartados (Evolución y Marcas, Medidas, Recuperación)", () => {
    render(
      <MemoryRouter>
        <ProgressPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("tab", { name: /evolución y marcas/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /medidas corporales/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /recuperación y wellness/i })).toBeInTheDocument();

    // En la subpestaña inicial (records) se muestra marcas personales
    expect(screen.getByText("Marcas personales")).toBeInTheDocument();

    // Conmutar a medidas corporales
    fireEvent.click(screen.getByRole("tab", { name: /medidas corporales/i }));
    expect(screen.getByText("Registrar medidas de hoy")).toBeInTheDocument();

    // Conmutar a recuperación y wellness
    fireEvent.click(screen.getByRole("tab", { name: /recuperación y wellness/i }));
    expect(screen.getByText("Cuestionario de recuperación de hoy")).toBeInTheDocument();
  });

  it("MemberProfile organiza la pantalla en 3 sub-apartados (Mi cuenta, Membresía y Pagos, Perfil deportivo)", () => {
    render(
      <MemoryRouter>
        <MemberProfile />
      </MemoryRouter>
    );

    expect(screen.getByRole("tab", { name: /mi cuenta/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /membresía y pagos/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /perfil deportivo/i })).toBeInTheDocument();

    // En mi cuenta se muestra el botón de cerrar sesión
    expect(screen.getByRole("button", { name: /cerrar sesión/i })).toBeInTheDocument();

    // Conmutar a perfil deportivo
    fireEvent.click(screen.getByRole("tab", { name: /perfil deportivo/i }));
    expect(screen.getByText(/perfil deportivo y objetivos/i)).toBeInTheDocument();
  });
});
