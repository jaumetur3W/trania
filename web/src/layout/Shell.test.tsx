import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemberShell } from "./Shell";

let brand: Record<string, unknown> = {};
const logout = vi.fn();
vi.mock("../brand", () => ({ useBrand: () => ({ brand, loading: false, isCustom: Boolean(brand.is_custom) }) }));
vi.mock("../auth", () => ({
  useAuth: () => ({ me: { id: "u1", first_name: "Ana", last_name: "López", role: "MEMBER", has_photo: false, gym_id: null, account_type: null }, logout, refreshMe: vi.fn() }),
}));
vi.mock("../hooks", () => ({ useApi: () => ({ data: null, loading: false, error: null, reload: vi.fn() }) }));

const items = [{ to: "/", label: "Inicio", icon: "home" as const }];
const renderShell = () => render(<MemoryRouter><MemberShell items={items}><p>contenido</p></MemberShell></MemoryRouter>);
const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } }));
afterEach(() => { vi.restoreAllMocks(); logout.mockClear(); });

describe("Barra superior de la app del socio", () => {
  it("muestra el nombre «TranIA» en texto y ninguna imagen (una imagen con la base «/trania» salía rota)", () => {
    brand = { name: "TranIA", is_custom: false, logo_url: null };
    const { container } = renderShell();
    expect(container.querySelector(".member-topbar .brand")).toHaveTextContent("TranIA");
    expect(container.querySelector(".member-topbar img")).toBeNull();
    expect(screen.getByRole("button", { name: "Mi cuenta y privacidad" })).toBeInTheDocument();   // el resto de la barra sigue
  });

  it("sí muestra la marca propia de un gimnasio", () => {
    brand = { name: "Gimnasio Olimpo", is_custom: true, logo_url: null };
    const { container } = renderShell();
    expect(container.querySelector(".member-topbar .brand")).toHaveTextContent("Gimnasio Olimpo");
  });
});

describe("Mi cuenta: privacidad y eliminación de la cuenta", () => {
  const open = async () => {
    brand = { name: "TranIA", is_custom: false, logo_url: null };
    renderShell();
    await userEvent.click(screen.getByRole("button", { name: "Mi cuenta y privacidad" }));
  };

  it("enlaza a los documentos legales", async () => {
    await open();
    const dialog = screen.getByRole("dialog");
    for (const [name, path] of [["Términos y condiciones", "/terminos"], ["Política de privacidad", "/privacidad"], ["Seguridad y tratamiento de datos", "/seguridad-datos"]]) {
      expect(await screen.findByRole("link", { name })).toHaveAttribute("href", path);
    }
    expect(dialog).toBeInTheDocument();
  });

  it("eliminar la cuenta pide confirmación escrita, llama a la API de supresión y cierra la sesión", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(() => json({ status: "anonymized" }));
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Eliminar mi cuenta" }));
    expect(screen.getByText(/No se puede deshacer/)).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "Eliminar definitivamente" });
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Confirmación para eliminar la cuenta"), "eliminar");   // sin distinguir mayúsculas
    expect(confirm).toBeEnabled();
    await userEvent.click(confirm);
    await waitFor(() => expect(logout).toHaveBeenCalled());
    const call = spy.mock.calls.find(([u]) => String(u).endsWith("/me/anonymize"));
    expect(call && (call[1] as RequestInit).method).toBe("POST");
  });

  it("si la supresión falla, se explica y no se cierra la sesión", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => json({ detail: "Tu cuenta no está vinculada a ninguna ficha de socio" }, 404));
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Eliminar mi cuenta" }));
    await userEvent.type(screen.getByLabelText("Confirmación para eliminar la cuenta"), "ELIMINAR");
    await userEvent.click(screen.getByRole("button", { name: "Eliminar definitivamente" }));
    expect(await screen.findByText(/no está vinculada a ninguna ficha/)).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });

  it("cancelar vuelve atrás sin llamar a la API", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(() => json({}));
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Eliminar mi cuenta" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("button", { name: "Eliminar mi cuenta" })).toBeInTheDocument();
    expect(spy.mock.calls.some(([u]) => String(u).endsWith("/me/anonymize"))).toBe(false);
  });
});
