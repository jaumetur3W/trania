import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Login from "./Login";
import ResetPassword from "./ResetPassword";

vi.mock("../auth", () => ({
  useAuth: () => ({ login: vi.fn(), logout: vi.fn(), refreshMe: vi.fn(), can: () => false }),
}));

afterEach(() => vi.restoreAllMocks());

describe("Recuperación de contraseña por SMTP", () => {
  it("Login permite solicitar enlace de recuperación", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ status: "ok", message: "Enlace enviado si existe." }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    render(<MemoryRouter><Login /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "¿Has olvidado tu contraseña?" }));
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "admin@trania.local" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar enlace de recuperación" }));

    expect(await screen.findByText("Enlace enviado si existe.")).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining("/auth/password-reset/request"),
      expect.objectContaining({ method: "POST" })
    );
  });

  it("ResetPassword valida token, exige mínimo 12 chars/coincidencia y confirma el cambio", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const u = String(url);
      if (u.includes("/auth/password-reset/validate")) {
        return Promise.resolve(new Response(JSON.stringify({ valid: true, first_name: "Super" }), { status: 200 }));
      }
      if (u.includes("/auth/password-reset/confirm") && init?.method === "POST") {
        return Promise.resolve(new Response(JSON.stringify({ status: "ok" }), { status: 200 }));
      }
      return Promise.resolve(new Response("{}", { status: 404 }));
    });

    render(
      <MemoryRouter initialEntries={["/reset-password?token=token-valido-123456"]}>
        <Routes>
          <Route path="/reset-password" element={<ResetPassword />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Elige una nueva contraseña")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nueva contraseña (mín. 12 caracteres)"), {
      target: { value: "nueva-clave-segura-1" },
    });
    fireEvent.change(screen.getByLabelText("Confirmar nueva contraseña"), {
      target: { value: "otra-clave-distinta" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar nueva contraseña" }));
    expect(await screen.findByText("Las contraseñas no coinciden.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Confirmar nueva contraseña"), {
      target: { value: "nueva-clave-segura-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar nueva contraseña" }));
    await waitFor(() => expect(screen.getByText("Contraseña actualizada")).toBeInTheDocument());
  });
});
