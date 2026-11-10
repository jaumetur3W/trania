import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { CoachScreen } from "../screens/Coach";
import { SessionProvider } from "../session";
import type { ApiClient } from "../api";

const mockStatus = {
  enabled: true,
  provider: "ollama",
  model: "qwen2.5:7b-instruct",
  base_url: "http://127.0.0.1:11434",
  is_healthy: true,
  quota_used_today: 3,
  quota_limit_daily: 30,
  plan_tier: "pro",
  plan_name: "Pro",
  feature_allowed: true,
  gym_quota_used_today: 10,
  gym_quota_limit_daily: 500,
};

const mockConversations = [
  {
    id: "c-1",
    title: "Consulta sobre sentadillas",
    created_at: "2026-11-10T10:00:00Z",
    updated_at: "2026-11-10T10:05:00Z",
    message_count: 2,
  },
];

const mockDetail = {
  id: "c-1",
  title: "Consulta sobre sentadillas",
  created_at: "2026-11-10T10:00:00Z",
  updated_at: "2026-11-10T10:05:00Z",
  messages: [
    {
      id: "m-1",
      role: "user",
      content: "¿Cómo mejorar mi profundidad?",
      proposal: null,
      created_at: "2026-11-10T10:00:00Z",
    },
    {
      id: "m-2",
      role: "assistant",
      content: "Trabaja la dorsiflexión del tobillo antes de la serie efectiva.",
      proposal: {
        kind: "adjust_reps",
        adjustment: "Realiza 3 repeticiones pausadas",
        rationale: "Mejora el control motor en el punto de inversión",
        validation_status: "validated" as const,
        validation_notes: "Carga y fatiga compatibles con el perfil del atleta",
      },
      created_at: "2026-11-10T10:01:00Z",
    },
  ],
};

function makeMockClient(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    getMe: jest.fn().mockResolvedValue({ id: "u-1", email: "socio@gym.com", gym_id: "g-1" }),
    getAIStatus: jest.fn().mockResolvedValue(mockStatus),
    listAIConversations: jest.fn().mockResolvedValue(mockConversations),
    getAIConversation: jest.fn().mockResolvedValue(mockDetail),
    deleteAIConversation: jest.fn().mockResolvedValue(undefined),
    postAIChat: jest.fn().mockResolvedValue({
      conversation_id: "c-1",
      message_id: "m-3",
      reply: "Excelente ajuste, mantén RIR 2.",
      proposal: null,
      model: "qwen2.5:7b-instruct",
      tokens_used: 120,
      latency_ms: 250,
    }),
    explainRoutine: jest.fn().mockResolvedValue({
      explanation: "Rutina Torso Pierna adaptada a sobrecarga progresiva.",
      routine_name: "Torso Pierna 4 Días",
      goal: "hypertrophy",
      key_points: ["Frecuencia 2", "Gestión de fatiga"],
      model: "qwen2.5:7b-instruct",
      tokens_used: 150,
    }),
    analyzePlateau: jest.fn(),
    ...overrides,
  } as unknown as ApiClient;
}

describe("Mobile CoachScreen", () => {
  it("renderiza el estado de la IA y el historial de mensajes", async () => {
    const client = makeMockClient();

    render(
      <SessionProvider client={client}>
        <CoachScreen />
      </SessionProvider>
    );

    expect(await screen.findByText("TranIA Coach")).toBeTruthy();
    expect(await screen.findByText(/Motor qwen2.5:7b-instruct/i)).toBeTruthy();
    expect(await screen.findByText(/3 \/ 30 hoy/i)).toBeTruthy();
    expect(await screen.findByText("¿Cómo mejorar mi profundidad?")).toBeTruthy();
    expect(await screen.findByText(/Trabaja la dorsiflexión/i)).toBeTruthy();
    expect(await screen.findByText(/Validada por motor/i)).toBeTruthy();
  });

  it("permite enviar un mensaje y muestra la respuesta del coach", async () => {
    const client = makeMockClient();

    render(
      <SessionProvider client={client}>
        <CoachScreen />
      </SessionProvider>
    );

    const input = await screen.findByPlaceholderText(/Consulta sobre tu entrenamiento/i);
    fireEvent.changeText(input, "¿Mantengo las repeticiones?");
    const sendBtn = screen.getByText("Enviar");

    await act(async () => {
      fireEvent.press(sendBtn);
    });

    await waitFor(() => {
      expect(client.postAIChat).toHaveBeenCalledWith("¿Mantengo las repeticiones?", "c-1");
      expect(screen.getByText("Excelente ajuste, mantén RIR 2.")).toBeTruthy();
    });
  });

  it("muestra aviso y bloquea la entrada si el gimnasio está en plan Free", async () => {
    const freeStatus = {
      ...mockStatus,
      plan_tier: "free",
      plan_name: "Free",
      feature_allowed: false,
      quota_limit_daily: 0,
    };
    const client = makeMockClient({
      getAIStatus: jest.fn().mockResolvedValue(freeStatus),
      listAIConversations: jest.fn().mockResolvedValue([]),
    });

    render(
      <SessionProvider client={client}>
        <CoachScreen />
      </SessionProvider>
    );

    expect(await screen.findByText(/Plan Free \(Sin IA\)/i)).toBeTruthy();
    expect(
      await screen.findByText(/Plan Free: TranIA Coach requiere un plan comercial PRO o ELITE/i)
    ).toBeTruthy();
    expect(screen.getByPlaceholderText(/No disponible en plan Free/i)).toBeTruthy();
  });
});
