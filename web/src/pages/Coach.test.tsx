import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CoachPage, { ProposalCard } from "./Coach";
import type { AIProposal } from "../api";

const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status }));

const mockStatus = {
  enabled: true,
  provider: "ollama",
  model: "qwen2.5:7b-instruct",
  base_url: "http://127.0.0.1:11434",
  is_healthy: true,
  quota_used_today: 4,
  quota_limit_daily: 30,
  plan_tier: "pro",
  plan_name: "Pro",
  feature_allowed: true,
  gym_quota_used_today: 12,
  gym_quota_limit_daily: 500,
};

const mockConversations = [
  {
    id: "c1",
    title: "Consulta sobre sentadillas",
    created_at: "2026-11-10T10:00:00Z",
    updated_at: "2026-11-10T10:05:00Z",
    message_count: 2,
  },
];

const mockDetail = {
  id: "c1",
  title: "Consulta sobre sentadillas",
  created_at: "2026-11-10T10:00:00Z",
  updated_at: "2026-11-10T10:05:00Z",
  messages: [
    {
      id: "m1",
      role: "user",
      content: "¿Cómo mejorar mi profundidad?",
      proposal: null,
      created_at: "2026-11-10T10:00:00Z",
    },
    {
      id: "m2",
      role: "assistant",
      content: "Trabaja la movilidad de tobillo y mantén el torso erguido.",
      proposal: null,
      created_at: "2026-11-10T10:01:00Z",
    },
  ],
};

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("TranIA Coach - ProposalCard", () => {
  it("muestra claramente una propuesta validada por el motor biomecánico", () => {
    const proposal: AIProposal = {
      kind: "deload",
      exercise_id: null,
      exercise_name: null,
      adjustment: "Descarga del 20% en cargas durante 1 semana",
      rationale: "Fatiga acumulada detectada",
      details: {},
      validation_status: "validated",
      validation_notes: "Propuesta de descarga validada por el motor de recuperación.",
    };

    render(<ProposalCard proposal={proposal} />);
    expect(screen.getByText(/propuesta validada por motor biomecánico/i)).toBeInTheDocument();
    expect(screen.getByText(/descarga \(deload\)/i)).toBeInTheDocument();
    expect(screen.getByText(/descarga del 20% en cargas/i)).toBeInTheDocument();
    expect(screen.getByText(/propuesta de descarga validada por el motor/i)).toBeInTheDocument();
  });

  it("muestra claramente una propuesta rechazada por seguridad deportiva", () => {
    const proposal: AIProposal = {
      kind: "replace_exercise",
      exercise_id: null,
      exercise_name: "Press Militar",
      adjustment: "Sustituir por Press Militar con barra",
      rationale: "Sobrecarga de deltoides",
      details: {},
      validation_status: "rejected",
      validation_notes: "Rechazado por seguridad biomecánica: Estrés articular en hombro contraindicado.",
    };

    render(<ProposalCard proposal={proposal} />);
    expect(screen.getByText(/propuesta rechazada por seguridad deportiva/i)).toBeInTheDocument();
    expect(screen.getByText(/estrés articular en hombro contraindicado/i)).toBeInTheDocument();
  });
});

describe("TranIA Coach - CoachPage", () => {
  it("carga el estado del motor y lista el historial de conversaciones", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const u = String(url);
      if (u.includes("/me/ai/status")) return json(mockStatus);
      if (u.includes("/me/ai/conversations/c1")) return json(mockDetail);
      if (u.includes("/me/ai/conversations")) return json(mockConversations);
      return json({});
    });

    render(
      <MemoryRouter>
        <CoachPage />
      </MemoryRouter>
    );

    expect(screen.getByText("TranIA Coach")).toBeInTheDocument();
    expect(await screen.findByText(/qwen2.5:7b-instruct/i)).toBeInTheDocument();
    expect(await screen.findByText(/4 \/ 30 consultas hoy/i)).toBeInTheDocument();
    expect((await screen.findAllByText("Consulta sobre sentadillas")).length).toBeGreaterThanOrEqual(1);
    expect(await screen.findByText("¿Cómo mejorar mi profundidad?")).toBeInTheDocument();
    expect(await screen.findByText(/trabaja la movilidad de tobillo/i)).toBeInTheDocument();
  });

  it("permite enviar un nuevo mensaje y muestra la respuesta del coach", async () => {
    const chatReply = {
      conversation_id: "c1",
      message_id: "m3",
      reply: "Excelente progreso, sigue con RIR 2.",
      proposal: null,
      disclaimer: null,
      model: "qwen2.5:7b-instruct",
      tokens_used: 110,
      latency_ms: 220,
    };

    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const u = String(url);
      if (u.includes("/me/ai/status")) return json(mockStatus);
      if (u.includes("/me/ai/conversations/c1")) return json(mockDetail);
      if (u.includes("/me/ai/conversations")) return json(mockConversations);
      if (u.includes("/me/ai/chat") && init?.method === "POST") return json(chatReply);
      return json({});
    });

    render(
      <MemoryRouter>
        <CoachPage />
      </MemoryRouter>
    );

    const input = await screen.findByPlaceholderText(/haz una consulta a trania coach/i);
    await userEvent.type(input, "¿Debo mantener las repeticiones?");
    await userEvent.click(screen.getByRole("button", { name: /enviar/i }));

    expect(await screen.findByText("Excelente progreso, sigue con RIR 2.")).toBeInTheDocument();
  });

  it("muestra el aviso de error cuando el servidor devuelve 503 Service Unavailable", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const u = String(url);
      if (u.includes("/me/ai/status")) return json({ ...mockStatus, is_healthy: false });
      if (u.includes("/me/ai/conversations")) return json([]);
      if (u.includes("/me/ai/chat") && init?.method === "POST") {
        return json({ detail: "Servidor de modelos Ollama no accesible" }, 503);
      }
      return json({});
    });

    render(
      <MemoryRouter>
        <CoachPage />
      </MemoryRouter>
    );

    const input = await screen.findByPlaceholderText(/haz una consulta a trania coach/i);
    await userEvent.type(input, "Pregunta de prueba");
    await userEvent.click(screen.getByRole("button", { name: /enviar/i }));

    expect(await screen.findByText(/servidor de modelos ollama no accesible/i)).toBeInTheDocument();
  });

  it("permite abrir el modal de 'Explicar mi rutina'", async () => {
    const explainData = {
      explanation: "Tu rutina Torso Pierna está optimizada para frecuencia 2...",
      routine_name: "Torso Pierna 4 Días",
      goal: "hypertrophy",
      key_points: ["Frecuencia 2 por grupo muscular", "Sobrecarga progresiva"],
      model: "qwen2.5:7b-instruct",
      tokens_used: 180,
    };

    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const u = String(url);
      if (u.includes("/me/ai/status")) return json(mockStatus);
      if (u.includes("/me/ai/conversations")) return json([]);
      if (u.includes("/me/ai/explain-routine")) return json(explainData);
      return json({});
    });

    render(
      <MemoryRouter>
        <CoachPage />
      </MemoryRouter>
    );

    const explainBtn = screen.getByRole("button", { name: /explicar mi rutina/i });
    await userEvent.click(explainBtn);

    expect(await screen.findByText(/explicación de tu rutina activa con trania coach/i)).toBeInTheDocument();
    expect(await screen.findByText(/tu rutina torso pierna está optimizada para frecuencia 2/i)).toBeInTheDocument();
    expect(screen.getByText("Frecuencia 2 por grupo muscular")).toBeInTheDocument();
  });

  it("bloquea el formulario y muestra aviso si el gimnasio está en el plan Free", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const u = String(url);
      if (u.includes("/me/ai/status")) {
        return json({
          ...mockStatus,
          plan_tier: "free",
          plan_name: "Free",
          feature_allowed: false,
          quota_limit_daily: 0,
        });
      }
      if (u.includes("/me/ai/conversations")) return json([]);
      return json({});
    });

    render(
      <MemoryRouter>
        <CoachPage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Plan Free \(Sin IA\)/i)).toBeInTheDocument();
    expect(await screen.findByText(/TranIA Coach requiere un plan comercial con módulo de inteligencia activo/i)).toBeInTheDocument();
    const textarea = screen.getByPlaceholderText(/trania coach no está disponible en el plan free/i);
    expect(textarea).toBeDisabled();
    expect(screen.getByRole("button", { name: /enviar/i })).toBeDisabled();
  });
});
