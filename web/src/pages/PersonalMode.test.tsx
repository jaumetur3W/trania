import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import JoinGym from "./JoinGym";
import { LEGAL_VERSION } from "../legal/entity";
import Login from "./Login";
import { MemberHome, MemberProfile } from "./MemberViews";

const h = vi.hoisted(() => ({ accountType: "personal" as string | null, urls: [] as (string | null)[], post: vi.fn(async () => ({})), refreshMe: vi.fn(async () => undefined), unaffiliated: false }));

vi.mock("../auth", () => ({
  useAuth: () => ({
    me: {
      id: "u1", email: "yo@trania.app", first_name: "Ana", last_name: "López", role: "MEMBER", gym_id: "g-personal",
      gym_name: "Espacio personal", gym_plan_tier: "personal", account_type: h.accountType,
      gym_plan_features: ["tracking", "intelligence", "explainability", "wellness"], has_photo: false,
      // usuario recién registrado que todavía no tiene ni gimnasio ni espacio personal
      ...(h.unaffiliated ? { gym_id: null, gym_name: null, gym_plan_tier: null, account_type: null, gym_plan_features: undefined } : {}),
    },
    login: vi.fn(async () => undefined), logout: vi.fn(), refreshMe: h.refreshMe, can: () => false,
  }),
}));

vi.mock("../hooks", () => ({
  useApi: (url: string | null) => {
    h.urls.push(url);
    return { data: null, loading: false, error: null, reload: vi.fn() };
  },
}));

vi.mock("../api", async (orig) => {
  const mod = await orig<typeof import("../api")>();
  return { ...mod, http: { ...mod.http, post: h.post } };
});

beforeEach(() => { h.accountType = "personal"; h.urls.length = 0; h.post.mockClear(); h.refreshMe.mockClear(); h.unaffiliated = false; });

describe("Entrenar sin gimnasio (cuenta personal)", () => {
  it("el inicio no pide ni muestra nada de gimnasio: membresía, QR, clases ni suscripción", () => {
    render(<MemoryRouter><MemberHome /></MemoryRouter>);
    expect(screen.getByText("Hola, Ana")).toBeInTheDocument();
    expect(screen.queryByText("Acceso al gimnasio")).not.toBeInTheDocument();
    expect(screen.queryByText("Tu suscripción")).not.toBeInTheDocument();
    expect(screen.queryByText("Clases reservadas")).not.toBeInTheDocument();
    expect(screen.queryByText("Asistente de configuración de perfil")).not.toBeInTheDocument();
    const asked = h.urls.filter(Boolean) as string[];
    expect(asked.some((u) => u.includes("/me/memberships") || u.includes("/me/qr") || u.includes("/me/bookings"))).toBe(false);
    expect(asked.some((u) => u.includes("/me/workouts"))).toBe(true); // el entrenamiento sí
    // en lugar del QR, la puerta para unirse a un gimnasio
    expect(screen.getByRole("link", { name: "Unirme a un gimnasio" })).toHaveAttribute("href", "/join");
  });

  it("la pantalla de unirse a un gimnasio avisa de que el historial se lleva y no ofrece 'entrenar sin gimnasio'", () => {
    render(<MemoryRouter><JoinGym /></MemoryRouter>);
    expect(screen.getByText(/Tu historial se viene contigo/)).toBeInTheDocument();
    expect(screen.queryByText("Entrenar sin gimnasio")).not.toBeInTheDocument();
    expect(screen.queryByText("Asistente de configuración inicial")).not.toBeInTheDocument();
  });

  it("el perfil oculta la pestaña de membresía y pagos", () => {
    render(<MemoryRouter><MemberProfile /></MemoryRouter>);
    expect(screen.queryByText("Membresía y Pagos")).not.toBeInTheDocument();
    expect(screen.getByText("Perfil deportivo")).toBeInTheDocument();
  });

  it("al registrarse se puede elegir entrenar por cuenta propia (opción por defecto)", async () => {
    render(<MemoryRouter><Login /></MemoryRouter>);
    fireEvent.click(screen.getByText("Crear una cuenta nueva"));
    expect(screen.getByLabelText(/Entrenar por mi cuenta/)).toBeChecked();
    // sin aceptar los términos y la política de privacidad no se puede crear la cuenta
    expect(screen.getByRole("button", { name: "Crear cuenta" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/He leído y acepto los términos y condiciones/));
    expect(screen.getByRole("button", { name: "Crear cuenta" })).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Ana" } });
    fireEvent.change(screen.getByLabelText("Apellidos"), { target: { value: "López" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ana@example.com" } });
    fireEvent.change(screen.getByLabelText("Contraseña"), { target: { value: "clave-larga-segura-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear cuenta" }));
    await waitFor(() => expect(h.post).toHaveBeenCalledWith("/auth/register", expect.objectContaining({ account_type: "independent", accept_terms: true, terms_version: LEGAL_VERSION })));
  });

  it("quien aún no tiene gimnasio puede empezar a entrenar sin él", async () => {
    h.unaffiliated = true;
    h.accountType = "gym";
    render(<MemoryRouter><JoinGym /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Entrenar sin gimnasio" }));
    await waitFor(() => expect(h.post).toHaveBeenCalledWith("/me/personal/activate"));
    await waitFor(() => expect(h.refreshMe).toHaveBeenCalled());
  });
});
