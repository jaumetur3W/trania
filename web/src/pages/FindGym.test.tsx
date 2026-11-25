import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemberShell } from "../layout/Shell";
import JoinGym from "./JoinGym";

const h = vi.hoisted(() => ({ personal: true, nogym: false }));

vi.mock("../auth", () => ({
  useAuth: () => ({
    me: h.nogym
      ? { id: "u1", first_name: "Ana", last_name: "López", role: "MEMBER", gym_id: null, account_type: null, has_photo: false, permissions: [] }
      : h.personal
      ? { id: "u1", first_name: "Ana", last_name: "López", role: "MEMBER", gym_id: "g-personal", account_type: "personal", has_photo: false, permissions: [] }
      : { id: "u1", first_name: "Ana", last_name: "López", role: "MEMBER", gym_id: "g1", account_type: "gym", has_photo: false, permissions: [] },
    refreshMe: async () => {}, logout: () => {}, can: () => false,
  }),
}));
vi.mock("../brand", () => ({ useBrand: () => ({ brand: { name: "TranIA", logo_url: null } }) }));

const json = (b: unknown) => Promise.resolve(new Response(JSON.stringify(b), { status: 200, headers: { "Content-Type": "application/json" } }));
const GYMS = [
  { id: "g1", name: "Iron Madrid", city: "Madrid", training_included: true },
  { id: "g2", name: "Fit Málaga", city: "Málaga", training_included: false },
];
let asked: string[] = [];

beforeEach(() => {
  h.personal = true;
  h.nogym = false;
  asked = [];
  vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
    const u = String(url);
    asked.push(u);
    if (u.endsWith("/onboarding/gyms")) return json(GYMS);
    if (u.includes("/onboarding/gyms/") && u.endsWith("/plans")) return json([]);
    return json([]);
  });
});
afterEach(() => vi.restoreAllMocks());

const shell = () => render(
  <MemoryRouter initialEntries={["/"]}>
    <MemberShell items={[{ to: "/", label: "Inicio", icon: "home" }]}>
      <Routes>
        <Route path="/" element={<p>pantalla de inicio</p>} />
        <Route path="/join" element={<JoinGym />} />
      </Routes>
    </MemberShell>
  </MemoryRouter>,
);

describe("QR de quien entrena por su cuenta", () => {
  it("no hay QR: se avisa y un botón lleva a los gimnasios", async () => {
    shell();
    await userEvent.click(screen.getByRole("button", { name: "Ver mi QR de acceso" }));
    expect(screen.getByRole("heading", { name: "Aún no tienes gimnasio" })).toBeInTheDocument();
    expect(asked.some((u) => u.includes("/me/qr"))).toBe(false);          // ni siquiera se pide un QR que no existe

    await userEvent.click(screen.getByRole("button", { name: "Ver gimnasios cercanos" }));
    expect(await screen.findByRole("heading", { name: "Gimnasios cercanos" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Aún no tienes gimnasio" })).not.toBeInTheDocument();   // el aviso se cierra
    expect(await screen.findByText("Iron Madrid")).toBeInTheDocument();
    // no se le ofrece «Entrenar sin gimnasio»: ya lo hace
    expect(screen.queryByRole("button", { name: "Entrenar sin gimnasio" })).not.toBeInTheDocument();
    expect(screen.getByText(/conservas todo tu historial/i)).toBeInTheDocument();
  });

  it("quien se registró para unirse a un gimnasio y aún no lo ha hecho tampoco tiene QR: mismo aviso, sin pedir /me/qr", async () => {
    h.nogym = true;
    shell();
    await userEvent.click(screen.getByRole("button", { name: "Ver mi QR de acceso" }));
    expect(screen.getByRole("heading", { name: "Aún no tienes gimnasio" })).toBeInTheDocument();
    expect(asked.some((u) => u.includes("/me/qr"))).toBe(false);
  });

  it("«Ahora no» cierra el aviso sin navegar", async () => {
    shell();
    await userEvent.click(screen.getByRole("button", { name: "Ver mi QR de acceso" }));
    await userEvent.click(screen.getByRole("button", { name: "Ahora no" }));
    expect(screen.queryByRole("heading", { name: "Aún no tienes gimnasio" })).not.toBeInTheDocument();
    expect(screen.getByText("pantalla de inicio")).toBeInTheDocument();
  });

  it("un socio de gimnasio sigue viendo su QR (se pide /me/qr)", async () => {
    h.personal = false;
    shell();
    await userEvent.click(screen.getByRole("button", { name: "Ver mi QR de acceso" }));
    await waitFor(() => expect(asked.some((u) => u.includes("/me/qr"))).toBe(true));
    expect(screen.queryByRole("heading", { name: "Aún no tienes gimnasio" })).not.toBeInTheDocument();
  });
});

describe("Gimnasios cercanos", () => {
  const joinPage = () => render(<MemoryRouter><JoinGym /></MemoryRouter>);

  it("se busca por ciudad o nombre sin importar mayúsculas ni tildes", async () => {
    joinPage();
    expect(await screen.findByText("Fit Málaga")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Buscar gimnasio por nombre o ciudad"), "malaga");
    expect(screen.getByText("Fit Málaga")).toBeInTheDocument();
    expect(screen.queryByText("Iron Madrid")).not.toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("Buscar gimnasio por nombre o ciudad"));
    await userEvent.type(screen.getByLabelText("Buscar gimnasio por nombre o ciudad"), "zzz");
    expect(screen.getByText(/Ningún gimnasio coincide/)).toBeInTheDocument();
  });

  it("avisa de que un gimnasio sin plan de inteligencia no permite generar rutinas", async () => {
    joinPage();
    await userEvent.click((await screen.findAllByRole("button", { name: "Ver tarifas" }))[1]);   // Fit Málaga
    expect(await screen.findByText(/no incluye rutinas inteligentes/i)).toBeInTheDocument();
  });

  it("no avisa si el gimnasio sí las incluye", async () => {
    joinPage();
    await userEvent.click((await screen.findAllByRole("button", { name: "Ver tarifas" }))[0]);   // Iron Madrid
    expect(await screen.findByRole("heading", { name: "Iron Madrid" })).toBeInTheDocument();
    expect(screen.queryByText(/no incluye rutinas inteligentes/i)).not.toBeInTheDocument();
  });
});
