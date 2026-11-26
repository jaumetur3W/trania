import { NavigationContainer } from "@react-navigation/native";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import * as WebBrowser from "expo-web-browser";
import { BrandProvider, DEFAULT_BRAND } from "../brand";
import { tokenStore } from "../lib/tokenStore";
import { WEEKDAYS, weekdayIndex } from "../lib/schedule";
import { HomeScreen } from "../screens/Home";
import { PlanView } from "../screens/Train";
import { SessionEditorModal } from "../screens/SessionEditor";
import { SessionProvider } from "../session";
import type { ApiClient } from "../api";

jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn().mockResolvedValue({ type: "dismiss" }) }));

const user = (account_type: "gym" | "personal" | null) => ({
  id: "u-1", email: "yo@example.com", first_name: "Ana", last_name: "López", role: "MEMBER", permissions: [],
  gym_plan_tier: account_type === "gym" ? "pro" : "personal", account_type,
  gym_plan_features: ["tracking", "intelligence", "explainability", "wellness"],
});

// La rutina se enlaza con días relativos a HOY para que el test no dependa de en qué día se ejecute.
const today = weekdayIndex(new Date());
const session = (id: string, day_index: number, name: string, weekday: number) => ({
  id, day_index, weekday, name, est_minutes: 45, exercises: [{ id: `w-${id}`, exercise_id: `e-${id}`, exercise_name: `Press ${name}`, role: "main", sets: 3, reps_min: 8, reps_max: 10, rest_seconds: 90, rir_target: 2 }],
});
const PLAN = {
  id: "p1", name: "Rutina de hipertrofia", goal: "hypertrophy", status: "active", created_at: "2026-11-20T10:00:00Z",
  rationale: [], warnings: [], weekly_sets: {},
  sessions: [session("s1", 1, "Cuerpo A", (today + 4) % 7), session("s2", 2, "Cuerpo B", today), session("s3", 3, "Cuerpo C", (today + 2) % 7)],
};
const doneToday = () => { const at = new Date().toISOString(); return { id: "w1", session_name: "Cuerpo B", status: "completed", started_at: at, finished_at: at, feeling: 4, working_sets: 12, volume_kg: 3000 }; };

const api = (account_type: "gym" | "personal" | null, history: unknown[] = [], over: Record<string, unknown> = {}): ApiClient => ({
  me: jest.fn().mockResolvedValue(user(account_type)),
  member: jest.fn().mockResolvedValue({ id: "m-1", status: "active", joined_at: "2026-01-15" }),
  photo: jest.fn().mockResolvedValue(null),
  memberships: jest.fn().mockResolvedValue([]),
  plans: jest.fn().mockResolvedValue([]),
  bookings: jest.fn().mockResolvedValue([]),
  schedules: jest.fn().mockResolvedValue([]),
  classes: jest.fn().mockResolvedValue([]),
  qr: jest.fn().mockResolvedValue({ access_code: "SECRETO" }),
  dailyCheckin: jest.fn().mockResolvedValue(null),
  currentWorkout: jest.fn().mockResolvedValue(null),
  workoutPlans: jest.fn().mockResolvedValue([{ id: "p1", name: PLAN.name, goal: "hypertrophy", status: "active", created_at: PLAN.created_at }]),
  workoutPlan: jest.fn().mockResolvedValue(PLAN),
  workoutHistory: jest.fn().mockResolvedValue(history),
  myBranding: jest.fn().mockResolvedValue(DEFAULT_BRAND),
  setToken: jest.fn(),
  ...over,
} as unknown as ApiClient);

beforeEach(() => { jest.spyOn(tokenStore, "get").mockResolvedValue("jwt"); (WebBrowser.openBrowserAsync as jest.Mock).mockClear(); });

const mount = (client: ApiClient) =>
  render(
    <NavigationContainer>
      <SessionProvider client={client}>
        <BrandProvider initialBrand={DEFAULT_BRAND}>
          <HomeScreen />
        </BrandProvider>
      </SessionProvider>
    </NavigationContainer>
  );

describe("Inicio: sesión de hoy / siguiente", () => {
  it("si hoy no ha entrenado muestra «Tu entrenamiento de hoy» con la sesión de hoy", async () => {
    mount(api("gym"));
    expect(await screen.findByText("Tu entrenamiento de hoy")).toBeTruthy();
    expect(screen.getByText("Cuerpo B")).toBeTruthy();
    expect(screen.queryByText("Tu siguiente sesión")).toBeNull();
  });

  it("si hoy ya ha registrado un entrenamiento muestra «Tu siguiente sesión»", async () => {
    mount(api("gym", [doneToday()]));
    expect(await screen.findByText("Tu siguiente sesión")).toBeTruthy();
    expect(screen.getByText("Cuerpo C")).toBeTruthy();
    expect(screen.getByText(/Hoy ya has entrenado/)).toBeTruthy();
    expect(screen.queryByText("Tu entrenamiento de hoy")).toBeNull();
  });

  it("sin rutina activa no pide el detalle ni el historial", async () => {
    const client = api("gym", [], { workoutPlans: jest.fn().mockResolvedValue([]) });
    mount(client);
    expect(await screen.findByText(/Hola, Ana/)).toBeTruthy();
    expect(client.workoutPlan).not.toHaveBeenCalled();
    expect(client.workoutHistory).not.toHaveBeenCalled();
  });
});

describe("Inicio: QR de quien entrena por su cuenta", () => {
  it("no hay QR: avisa y un botón abre los gimnasios en la web", async () => {
    const client = api("personal");
    mount(client);
    expect(await screen.findByText("Tu código de acceso")).toBeTruthy();
    expect(screen.getByText(/Aún no tienes gimnasio/)).toBeTruthy();
    expect(client.qr).not.toHaveBeenCalled();
    fireEvent.press(screen.getByLabelText("Ver gimnasios cercanos"));
    await waitFor(() => expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(expect.stringMatching(/\/join$/)));
  });

  it("quien aún no se ha unido a ningún gimnasio (account_type null) tampoco ve QR: se le ofrece buscar uno", async () => {
    const client = api(null);
    mount(client);
    expect(await screen.findByText(/Aún no tienes gimnasio/)).toBeTruthy();
    expect(screen.queryByLabelText("Código QR de acceso al gimnasio")).toBeNull();
    expect(client.qr).not.toHaveBeenCalled();
  });

  it("un socio de gimnasio sigue viendo su QR y no el aviso", async () => {
    const client = api("gym");
    mount(client);
    await waitFor(() => expect(client.qr).toHaveBeenCalled());
    expect(screen.queryByText(/Aún no tienes gimnasio/)).toBeNull();
  });
});

describe("Rutina: el lápiz edita ejercicios, series y día", () => {
  const mountPlan = (onEditSession: jest.Mock, status = "active") =>
    render(
      <BrandProvider initialBrand={DEFAULT_BRAND}>
        <PlanView plan={{ ...PLAN, status } as never} onEditSession={onEditSession} />
      </BrandProvider>
    );

  it("ya no hay chips de día en la tarjeta: el lápiz abre el editor de esa sesión y el día asignado se ve", () => {
    const onEditSession = jest.fn();
    mountPlan(onEditSession);
    expect(screen.queryByLabelText("Día de la semana de Cuerpo A")).toBeNull();
    expect(screen.getByText(WEEKDAYS[today])).toBeTruthy();                       // «Cuerpo B» es la de hoy
    fireEvent.press(screen.getByLabelText(/^Editar Cuerpo A \(día/));
    expect(onEditSession).toHaveBeenCalledWith(expect.objectContaining({ id: "s1" }));
  });

  it("una rutina archivada no se puede editar", () => {
    mountPlan(jest.fn(), "archived");
    expect(screen.queryByLabelText(/^Editar Cuerpo A/)).toBeNull();
  });
});

describe("Editor de sesión (lápiz)", () => {
  const catalog = [
    { id: "x1", name: "Curl de bíceps", primary_muscle: "biceps", secondary_muscles: [], equipment: [], movement_pattern: "elbow_flexion", reps_min: 10, reps_max: 15 },
    { id: "e-s1", name: "Press Cuerpo A", primary_muscle: "chest", secondary_muscles: [], equipment: [], movement_pattern: "horizontal_push", reps_min: 8, reps_max: 10 },
  ];
  const mountEditor = (over: Record<string, unknown> = {}) => {
    const client = api("gym", [], { editPlanSession: jest.fn().mockResolvedValue(PLAN), exercisesCatalog: jest.fn().mockResolvedValue(catalog), ...over });
    const onSaved = jest.fn();
    const onClose = jest.fn();
    render(
      <SessionProvider client={client}>
        <BrandProvider initialBrand={DEFAULT_BRAND}>
          <SessionEditorModal plan={PLAN as never} session={PLAN.sessions[0] as never} onClose={onClose} onSaved={onSaved} />
        </BrandProvider>
      </SessionProvider>
    );
    return { client, onSaved, onClose };
  };

  it("cambiar el día y las series guarda la sesión con esos valores y se cierra", async () => {
    const { client, onSaved, onClose } = mountEditor();
    fireEvent.press(await screen.findByText("Mié"));
    fireEvent.changeText(screen.getByLabelText("Series de Press Cuerpo A"), "5");
    fireEvent.press(screen.getByText("Guardar cambios"));
    await waitFor(() => expect(client.editPlanSession).toHaveBeenCalled());
    expect(client.editPlanSession).toHaveBeenCalledWith("p1", "s1", { weekday: 2, exercises: [{ id: "w-s1", sets: 5, reps_min: 8, reps_max: 10 }] });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
  });

  it("sin tocar el día no se envía weekday", async () => {
    const { client } = mountEditor();
    fireEvent.press(await screen.findByText("Guardar cambios"));
    await waitFor(() => expect(client.editPlanSession).toHaveBeenCalled());
    expect((client.editPlanSession as jest.Mock).mock.calls[0][2]).toEqual({ exercises: [{ id: "w-s1", sets: 3, reps_min: 8, reps_max: 10 }] });
  });

  it("permite añadir un ejercicio del catálogo y quitar el que había", async () => {
    const { client } = mountEditor();
    fireEvent.press(await screen.findByText("Añadir ejercicio"));
    fireEvent.changeText(await screen.findByLabelText("Buscar ejercicio"), "curl");
    expect(screen.queryByText(/Press Cuerpo A · /)).toBeNull();                      // el que ya está no se ofrece
    fireEvent.press(await screen.findByText("Curl de bíceps · Bíceps"));
    fireEvent.press(screen.getByLabelText("Quitar Press Cuerpo A"));
    fireEvent.press(screen.getByText("Guardar cambios"));
    await waitFor(() => expect(client.editPlanSession).toHaveBeenCalled());
    expect((client.editPlanSession as jest.Mock).mock.calls[0][2]).toEqual({ exercises: [{ exercise_id: "x1", sets: 3, reps_min: 10, reps_max: 15 }] });
  });

  it("no deja guardar valores inválidos y lo explica", async () => {
    const { client } = mountEditor();
    fireEvent.changeText(await screen.findByLabelText("Repeticiones mínimas de Press Cuerpo A"), "12");
    expect(screen.getByText(/mínimas no pueden superar a las máximas/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Guardar cambios" }).props.accessibilityState).toMatchObject({ disabled: true });
    expect(client.editPlanSession).not.toHaveBeenCalled();
  });

  it("si el servidor rechaza el cambio se muestra el motivo y el editor sigue abierto", async () => {
    const { onClose } = mountEditor({ editPlanSession: jest.fn().mockRejectedValue(new Error("Solo se puede editar la rutina activa")) });
    fireEvent.press(await screen.findByText("Guardar cambios"));
    expect(await screen.findByText("Solo se puede editar la rutina activa")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});
