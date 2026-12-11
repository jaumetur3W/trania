import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EquipmentQrScanModal } from "./EquipmentQrScan";

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
const rooms = [{ id: "room-a", name: "Sala principal", capacity: 20 }];
const proposal = {
  source: "https://www.technogym.com/es/p/chest-press-700", info_url: "https://www.technogym.com/es/p/chest-press-700",
  fetched: true, name: "Chest Press 700", brand: "Technogym", category: "machine", serial_number: null, notes: null,
  confidence: { name: "medium", brand: "high", category: "low" }, warnings: [], already_registered: false,
};

afterEach(() => vi.restoreAllMocks());

describe("Alta de máquina por QR", () => {
  it("propone la ficha, deja corregirla y guarda lo corregido", async () => {
    const calls: { url: string; body: unknown }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url: String(url), body });
      return String(url).endsWith("/equipment/scan") ? json(proposal) : json({ id: "e1" }, 201);
    });
    const onDone = vi.fn(); const onClose = vi.fn();
    render(<EquipmentQrScanModal rooms={rooms} onDone={onDone} onClose={onClose} />);

    await userEvent.type(screen.getByLabelText(/pega el enlace del qr/i), proposal.source);
    await userEvent.click(screen.getByRole("button", { name: /analizar enlace/i }));

    expect(await screen.findByText(/¿es correcto\?/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Marca")).toHaveValue("Technogym");
    expect(screen.getByLabelText("Nombre")).toHaveValue("Chest Press 700");
    expect(screen.getByLabelText(/enlace del fabricante/i)).toHaveValue(proposal.info_url);
    expect(screen.getAllByText("Revísalo")).toHaveLength(1);  // solo el tipo, que se dedujo con poca seguridad

    const name = screen.getByLabelText("Nombre");
    await userEvent.clear(name);
    await userEvent.type(name, "Press de pecho zona A");
    await userEvent.selectOptions(screen.getByLabelText("Sala"), "room-a");
    await userEvent.click(screen.getByRole("button", { name: /es correcto: guardar/i }));

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
    const saved = calls.find((c) => c.url.endsWith("/equipment"))!.body;
    expect(saved).toMatchObject({ name: "Press de pecho zona A", brand: "Technogym", category: "machine", room_id: "room-a", info_url: proposal.info_url });
  });

  it("avisa si el QR ya estaba registrado y permite volver a escanear", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => json({ ...proposal, already_registered: true, warnings: ["No se pudo leer la página del fabricante: revisa los datos antes de guardar."] }));
    render(<EquipmentQrScanModal rooms={rooms} onDone={vi.fn()} onClose={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(/pega el enlace del qr/i), "x.com/a");
    await userEvent.click(screen.getByRole("button", { name: /analizar enlace/i }));
    expect(await screen.findByText(/mismo enlace/i)).toBeInTheDocument();
    expect(screen.getByText(/no se pudo leer la página/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /volver a escanear/i }));
    expect(screen.getByLabelText(/pega el enlace del qr/i)).toHaveValue("");
  });

  it("muestra el error del servidor cuando el enlace no es válido", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => json({ detail: "No se puede leer ese enlace: la dirección no es pública." }, 422));
    render(<EquipmentQrScanModal rooms={rooms} onDone={vi.fn()} onClose={vi.fn()} />);
    await userEvent.type(screen.getByLabelText(/pega el enlace del qr/i), "http://192.168.0.1/");
    await userEvent.click(screen.getByRole("button", { name: /analizar enlace/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/no es pública/i);
  });
});
