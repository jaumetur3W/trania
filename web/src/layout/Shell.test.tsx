import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { MemberShell } from "./Shell";

let brand: Record<string, unknown> = {};
vi.mock("../brand", () => ({ useBrand: () => ({ brand, loading: false, isCustom: Boolean(brand.is_custom) }) }));
vi.mock("../auth", () => ({ useAuth: () => ({ me: { id: "u1", first_name: "Ana", last_name: "López", role: "MEMBER", has_photo: false, gym_id: null, account_type: null }, logout: vi.fn() }) }));
vi.mock("../hooks", () => ({ useApi: () => ({ data: null, loading: false, error: null, reload: vi.fn() }) }));

const items = [{ to: "/", label: "Inicio", icon: "home" as const }];
const renderShell = () => render(<MemoryRouter><MemberShell items={items}><p>contenido</p></MemberShell></MemoryRouter>);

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
