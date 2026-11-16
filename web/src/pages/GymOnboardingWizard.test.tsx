import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import GymOnboardingWizard from "./GymOnboardingWizard";
import type { Gym } from "../api";

const mockGym: Gym = {
  id: "gym-123",
  name: "Gimnasio Titán",
  slug: "gimnasio-titan",
  city: "Valencia",
  is_active: true,
};

function json(data: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  }));
}

describe("GymOnboardingWizard", () => {
  it("permite recorrer los pasos del asistente y añadir máquinas, entrenadores y tarifas", async () => {
    let equipmentList = [
      { id: "eq-1", name: "Prensa de piernas 45°", category: "machine", room_id: "room-1", status: "available" },
    ];
    let trainerList: any[] = [];
    let planList: any[] = [];
    const rooms = [{ id: "room-1", name: "Sala principal", capacity: 20 }];

    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const u = String(url);
      const method = init?.method ?? "GET";

      if (u.includes("/rooms") && method === "GET") return json(rooms);
      if (u.includes("/equipment") && method === "GET") return json(equipmentList);
      if (u.includes("/equipment") && method === "POST") {
        const body = JSON.parse(String(init?.body));
        equipmentList.push({ id: `eq-${Date.now()}`, ...body, status: "available" });
        return json(equipmentList[equipmentList.length - 1], 201);
      }
      if (u.includes("/employees") && method === "GET") return json(trainerList);
      if (u.includes("/employees") && method === "POST") {
        const body = JSON.parse(String(init?.body));
        const newTrainer = { id: `emp-${Date.now()}`, ...body, specialties: body.specialties || [] };
        trainerList.push(newTrainer);
        return json(newTrainer, 201);
      }
      if (u.includes("/plans") && method === "GET") return json(planList);
      if (u.includes("/plans") && method === "POST") {
        const body = JSON.parse(String(init?.body));
        const newPlan = { id: `plan-${Date.now()}`, ...body, currency: "EUR" };
        planList.push(newPlan);
        return json(newPlan, 201);
      }
      return json([]);
    });

    const onClose = vi.fn();
    const onComplete = vi.fn();

    render(<GymOnboardingWizard gym={mockGym} onClose={onClose} onComplete={onComplete} />);

    // Verifica que el diálogo se abre con el nombre del gimnasio y las unidades mínimas
    expect(await screen.findByRole("heading", { name: /configuración de gimnasio titán/i })).toBeInTheDocument();
    expect(screen.getByText(/1\. Enumerar máquinas y equipamiento/i)).toBeInTheDocument();
    expect(screen.getByText(/admin@gimnasio-titan\.trania/i)).toBeInTheDocument();
    expect(screen.getByText(/sala principal/i)).toBeInTheDocument();

    // Añade una máquina con 1 clic (quick add)
    const quickBtn = screen.getByRole("button", { name: /cinta de correr profesional/i });
    await userEvent.click(quickBtn);

    expect(await screen.findByRole("button", { name: /cinta de correr profesional \(1\)/i })).toBeInTheDocument();

    // Avanza a entrenadores
    await userEvent.click(screen.getByRole("button", { name: /siguiente: entrenadores/i }));
    expect(await screen.findByRole("heading", { name: /2\. Crear entrenadores y monitores/i })).toBeInTheDocument();

    // Rellena el formulario de entrenador
    await userEvent.type(screen.getByLabelText(/^Nombre$/i), "Carlos");
    await userEvent.type(screen.getByLabelText(/^Apellidos$/i), "Ruiz Peña");
    await userEvent.click(screen.getByRole("button", { name: /crear entrenador/i }));

    await waitFor(() => {
      expect(screen.getByText("Carlos Ruiz Peña")).toBeInTheDocument();
    });

    // Avanza a tarifas
    await userEvent.click(screen.getByRole("button", { name: /siguiente: membresías/i }));
    expect(await screen.findByRole("heading", { name: /3\. Crear planes y tarifas de socios/i })).toBeInTheDocument();

    // Añade tarifa rápida
    const quickPlanBtn = screen.getByRole("button", { name: /cuota mensual completa/i });
    await userEvent.click(quickPlanBtn);

    await waitFor(() => {
      expect(screen.getAllByText(/cuota mensual completa/i).length).toBeGreaterThanOrEqual(2);
    });

    // Avanza a salas
    await userEvent.click(screen.getByRole("button", { name: /siguiente: salas/i }));
    expect(await screen.findByRole("heading", { name: /4\. Salas y espacios de entrenamiento/i })).toBeInTheDocument();
    expect(screen.getByText("Sala principal")).toBeInTheDocument();

    // Avanza a socios, clases y QR
    await userEvent.click(screen.getByRole("button", { name: /siguiente: socios/i }));
    expect(await screen.findByRole("heading", { name: /5\. Tus primeros socios/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /siguiente: clases/i }));
    expect(await screen.findByRole("heading", { name: /6\. Primera clase/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /siguiente: qr de acceso/i }));
    expect(await screen.findByRole("heading", { name: /7\. QR de acceso/i })).toBeInTheDocument();

    // Avanza al resumen
    await userEvent.click(screen.getByRole("button", { name: /ver resumen y finalizar/i }));
    expect(await screen.findByRole("heading", { name: /¡gimnasio configurado con éxito!/i })).toBeInTheDocument();

    // Finaliza
    await userEvent.click(screen.getByRole("button", { name: /comenzar a gestionar el gimnasio/i }));
    expect(onComplete).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
