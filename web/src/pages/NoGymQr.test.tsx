import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemberHome } from "./MemberViews";

// Sin gimnasio no hay QR de acceso: ni en el espacio personal ni cuando aún no se ha unido a uno (gym_id null).
let me: Record<string, unknown> = {};
vi.mock("../auth", () => ({ useAuth: () => ({ me, refreshMe: async () => {} }) }));

const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } }));
const urls: string[] = [];
function mockApi() {
  urls.length = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
    const u = String(url).split("?")[0];
    urls.push(u);
    if (u.endsWith("/me/qr")) return json({ access_code: "TRN-ABC123" });
    if (u.endsWith("/me/workouts/current")) return json(null);
    return json([]);
  });
}
const base = { id: "u1", first_name: "Ana", last_name: "López", role: "MEMBER", permissions: [] };
const renderHome = () => render(
  <MemoryRouter initialEntries={["/"]}>
    <Routes><Route path="/" element={<MemberHome />} /><Route path="/join" element={<p>Buscar gimnasio</p>} /></Routes>
  </MemoryRouter>,
);
afterEach(() => vi.restoreAllMocks());

describe("Inicio: acceso al gimnasio", () => {
  it("sin gimnasio (aún sin unirse) no se pide ni se enseña el QR y se ofrece buscar uno cercano", async () => {
    me = { ...base, gym_id: null, account_type: null };
    mockApi();
    renderHome();
    expect(await screen.findByText(/Aún no tienes gimnasio/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tu código QR de acceso" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ver gimnasios cercanos" }));
    expect(await screen.findByText("Buscar gimnasio")).toBeInTheDocument();
    expect(urls.some((u) => u.endsWith("/me/qr"))).toBe(false);
  });

  it("con gimnasio se enseña el QR", async () => {
    me = { ...base, gym_id: "g1", account_type: "gym" };
    mockApi();
    renderHome();
    expect(await screen.findByRole("button", { name: "Tu código QR de acceso" })).toBeInTheDocument();
    await waitFor(() => expect(urls.some((u) => u.endsWith("/me/qr"))).toBe(true));
    expect(screen.queryByText(/Aún no tienes gimnasio/)).not.toBeInTheDocument();
  });
});
