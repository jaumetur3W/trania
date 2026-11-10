import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth";
import Members from "./Members";

const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status }));

const admin = {
  id: "admin-1",
  gym_id: "gym-1",
  email: "admin@gimnasio.com",
  first_name: "Admin",
  last_name: "Principal",
  role: "ADMIN",
  permissions: ["members:create", "members:read", "members:update", "members:delete"],
};

const mockPlans = [
  {
    id: "plan-mensual",
    gym_id: "gym-1",
    name: "Tarifa Mensual Estándar",
    price_cents: 3999,
    currency: "EUR",
    duration_days: 30,
    is_active: true,
    category: "access",
  },
];

const existingMembers = [
  {
    id: "m-1",
    gym_id: "gym-1",
    first_name: "Laura",
    last_name: "Martínez",
    email: "laura@example.com",
    phone: "611223344",
    status: "active",
    joined_at: "2026-01-01",
    trainer_id: null,
    notes: null,
  },
];

beforeEach(() => {
  sessionStorage.clear();
  sessionStorage.setItem("trania.token", "test-token");
});

afterEach(() => vi.restoreAllMocks());

describe("Socios - creación de usuario socio con mensualidad", () => {
  it("permite crear un usuario que se hace socio automáticamente con su mensualidad", async () => {
    let memberPostBody: any = null;

    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const u = String(url);
      if (u.includes("/auth/me")) return json(admin);
      if (u.includes("/plans")) return json(mockPlans);
      if (u.includes("/users")) return json([]);
      if (init?.method === "POST" && u.includes("/members")) {
        memberPostBody = JSON.parse(String(init.body));
        return json({
          id: "m-new",
          gym_id: "gym-1",
          first_name: memberPostBody.first_name,
          last_name: memberPostBody.last_name,
          email: memberPostBody.email,
          user_id: "u-new",
          membership_id: "membership-new",
          status: "active",
          joined_at: "2026-11-10",
        });
      }
      return json(existingMembers);
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <Members />
        </AuthProvider>
      </MemoryRouter>
    );

    // Cargar la lista inicial de socios
    expect(await screen.findByText("Laura Martínez")).toBeInTheDocument();

    // Abrir modal de nuevo socio
    const nuevoBtn = screen.getByRole("button", { name: /nuevo socio/i });
    await userEvent.click(nuevoBtn);

    // Verificar que aparece el modal
    expect(await screen.findByRole("heading", { name: "Nuevo socio" })).toBeInTheDocument();

    // Comprobar que por defecto está en modo crear nuevo usuario
    expect(screen.getByLabelText("Acceso a la app de socios")).toHaveValue("create");

    // Rellenar formulario
    await userEvent.type(screen.getByLabelText("Nombre"), "Carlos");
    await userEvent.type(screen.getByLabelText("Apellidos"), "Gómez");
    await userEvent.type(screen.getByLabelText("Email"), "carlos.gomez@example.com");

    // Pulsar Generar contraseña
    const generarBtn = screen.getByRole("button", { name: /generar/i });
    await userEvent.click(generarBtn);
    const pwdInput = screen.getByPlaceholderText(/mín\. 12 caracteres/i);
    expect((pwdInput as HTMLInputElement).value.length).toBeGreaterThanOrEqual(12);

    // Seleccionar mensualidad inicial
    const selectPlan = screen.getByLabelText("Tarifa o mensualidad");
    await userEvent.selectOptions(selectPlan, "plan-mensual");

    // Guardar
    await userEvent.click(screen.getByRole("button", { name: /guardar/i }));

    await waitFor(() => expect(memberPostBody).not.toBeNull());

    expect(memberPostBody).toMatchObject({
      first_name: "Carlos",
      last_name: "Gómez",
      email: "carlos.gomez@example.com",
      create_user: true,
      plan_id: "plan-mensual",
    });
    expect(memberPostBody.password.length).toBeGreaterThanOrEqual(12);
  });
});
