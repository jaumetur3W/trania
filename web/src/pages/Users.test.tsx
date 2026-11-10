import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth";
import { ChangePassword } from "../ui";
import Users from "./Users";

const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status }));
const admin = { id: "a1", gym_id: "g", email: "admin@x.com", first_name: "Ada", last_name: "Min", role: "ADMIN", permissions: ["users:read", "users:update"] };
const member = { id: "m1", gym_id: "g", email: "socio@x.com", first_name: "Sam", last_name: "Socio", phone: null, role: "MEMBER", is_active: true };

beforeEach(() => { sessionStorage.clear(); sessionStorage.setItem("trania.token", "t"); });
afterEach(() => vi.restoreAllMocks());

describe("Contraseñas", () => {
  it("el admin genera una contraseña temporal y se muestra una sola vez", async () => {
    const posts: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const u = String(url);
      if (u.includes("/auth/me")) return json(admin);
      if (init?.method === "POST" && u.includes("/reset-password")) { posts.push(u); return json({ temporary_password: "Tmp-Clave-12345678" }); }
      return json([admin, member]);
    });
    render(<MemoryRouter><AuthProvider><Users /></AuthProvider></MemoryRouter>);
    expect(await screen.findByText("Sam Socio")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Contraseña" })).toHaveLength(1);       // no aparece para uno mismo
    await userEvent.click(screen.getByRole("button", { name: "Contraseña" }));
    await userEvent.click(screen.getByRole("button", { name: /generar contraseña temporal/i }));
    expect(await screen.findByLabelText("Contraseña temporal")).toHaveTextContent("Tmp-Clave-12345678");
    expect(screen.getByText(/se muestra una sola vez/i)).toBeInTheDocument();
    expect(posts[0]).toContain("/users/m1/reset-password");
  });

  it("cambiar la propia contraseña valida la repetición y guarda el token nuevo", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => json({ access_token: "nuevo-token" }));
    render(<ChangePassword />);
    await userEvent.type(screen.getByLabelText("Contraseña actual"), "vieja-clave-123");
    await userEvent.type(screen.getByLabelText(/^Nueva contraseña/), "clave-nueva-segura");
    await userEvent.type(screen.getByLabelText("Repite la nueva contraseña"), "otra-distinta-12");
    expect(screen.getByRole("alert")).toHaveTextContent("No coincide");
    expect(screen.getByRole("button", { name: /cambiar contraseña/i })).toBeDisabled();
    await userEvent.clear(screen.getByLabelText("Repite la nueva contraseña"));
    await userEvent.type(screen.getByLabelText("Repite la nueva contraseña"), "clave-nueva-segura");
    await userEvent.click(screen.getByRole("button", { name: /cambiar contraseña/i }));
    await waitFor(() => expect(sessionStorage.getItem("trania.token")).toBe("nuevo-token"));
    expect(await screen.findByText(/otras sesiones se han cerrado/i)).toBeInTheDocument();
  });
});
