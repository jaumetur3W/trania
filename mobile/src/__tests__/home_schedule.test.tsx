import { NavigationContainer } from "@react-navigation/native";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import * as WebBrowser from "expo-web-browser";
import { BrandProvider, DEFAULT_BRAND } from "../brand";
import { tokenStore } from "../lib/tokenStore";
import { weekdayIndex } from "../lib/schedule";
import { HomeScreen } from "../screens/Home";
import { PlanView } from "../screens/Train";
import { SessionProvider } from "../session";
import type { ApiClient } from "../api";

jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn().mockResolvedValue({ type: "dismiss" }) }));

const user = (account_type: "gym" | "personal") => ({
  id: "u-1", email: "yo@example.com", first_name: "Ana", last_name: "López", role: "MEMBER", permissions: [],
  gym_plan_tier: account_type === "gym" ? "pro" : "personal", account_type,
  gym_plan_features: ["tracking", "intelligence", "explainability", "wellness"],
});

// La rutina se enlaza con días relativos a HOY para que el test no dependa de en qué día se ejecute.
const today = weekdayIndex(new Date());
const session = (id: string, day_index: number, name: string, weekday: number) => ({
  id, day_index, weekday, name, est_minutes: 45, exercises: [{ exercise_name: `Press ${name}`, role: "main", sets: 3, reps_min: 8, reps_max: 10, rest_seconds: 90, rir_target: 2 }],
});
const PLAN = {
  id: "p1", name: "Rutina de hipertrofia", goal: "hypertrophy", status: "active", created_at: "2026-11-20T10:00:00Z",
  rationale: [], warnings: [], weekly_sets: {},
  sessions: [session("s1", 1, "Cuerpo A", (today + 4) % 7), session("s2", 2, "Cuerpo B", today), session("s3", 3, "Cuerpo C", (today + 2) % 7)],
};
const doneToday = () => { const at = new Date().toISOString(); return { id: "w1", session_name: "Cuerpo B", status: "completed", started_at: at, finished_at: at, feeling: 4, working_sets: 12, volume_kg: 3000 }; };

const api = (account_type: "gym" | "personal", history: unknown[] = [], over: Record<string, unknown> = {}): ApiClient => ({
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

  it("un socio de gimnasio sigue viendo su QR y no el aviso", async () => {
    const client = api("gym");
    mount(client);
    await waitFor(() => expect(client.qr).toHaveBeenCalled());
    expect(screen.queryByText(/Aún no tienes gimnasio/)).toBeNull();
  });
});

describe("Rutina: enlazar sesiones con días de la semana", () => {
  const mountPlan = (onChangeDay: jest.Mock, status = "active") =>
    render(
      <BrandProvider initialBrand={DEFAULT_BRAND}>
        <PlanView plan={{ ...PLAN, status } as never} onChangeDay={onChangeDay} />
      </BrandProvider>
    );

  it("al pulsar un día se enlaza esa sesión con él, y «Sin día» lo quita", () => {
    const onChangeDay = jest.fn();
    mountPlan(onChangeDay);
    const cuerpoA = () => within(screen.getByLabelText("Día de la semana de Cuerpo A"));
    fireEvent.press(cuerpoA().getByText("Mié"));
    expect(onChangeDay).toHaveBeenLastCalledWith(expect.objectContaining({ id: "s1" }), 2);
    fireEvent.press(cuerpoA().getByText("Sin día"));
    expect(onChangeDay).toHaveBeenLastCalledWith(expect.objectContaining({ id: "s1" }), null);
  });

  it("una rutina archivada no se puede reorganizar", () => {
    mountPlan(jest.fn(), "archived");
    expect(screen.queryByLabelText("Día de la semana de Cuerpo A")).toBeNull();
  });
});
