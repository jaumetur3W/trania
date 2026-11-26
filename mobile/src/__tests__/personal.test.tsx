import { NavigationContainer } from "@react-navigation/native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { BrandProvider, DEFAULT_BRAND } from "../brand";
import { tokenStore } from "../lib/tokenStore";
import { HomeScreen } from "../screens/Home";
import { LoginScreen } from "../screens/Login";
import { TrainScreen } from "../screens/Train";
import { SessionProvider } from "../session";
import type { ApiClient } from "../api";

const personalUser = {
  id: "u-1", email: "yo@example.com", first_name: "Ana", last_name: "López", role: "MEMBER", permissions: [],
  gym_plan_tier: "personal", account_type: "personal", gym_plan_features: ["tracking", "intelligence", "explainability", "wellness"],
};

const api = (over: Record<string, unknown> = {}): ApiClient => ({
  me: jest.fn().mockResolvedValue(personalUser),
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
  workoutPlans: jest.fn().mockResolvedValue([]),
  sportProfile: jest.fn().mockResolvedValue({ goal: "hypertrophy", experience_level: "intermediate", days_per_week: 4, session_minutes: 60, equipment: [], limitations: [] }),
  exercisesCatalog: jest.fn().mockResolvedValue([]),
  myBranding: jest.fn().mockResolvedValue(DEFAULT_BRAND),
  setToken: jest.fn(),
  ...over,
} as unknown as ApiClient);

beforeEach(() => { jest.spyOn(tokenStore, "get").mockResolvedValue("jwt"); });

const mount = (client: ApiClient, ui: React.ReactElement) =>
  render(
    <NavigationContainer>
      <SessionProvider client={client}>
        <BrandProvider initialBrand={DEFAULT_BRAND}>{ui}</BrandProvider>
      </SessionProvider>
    </NavigationContainer>
  );

describe("Entrenar sin gimnasio (cuenta personal)", () => {
  it("el inicio no muestra ni pide membresía, QR de acceso ni clases, pero sí el entrenamiento libre", async () => {
    const client = api();
    mount(client, <HomeScreen />);
    expect(await screen.findByText(/Hola, Ana/)).toBeTruthy();
    expect(screen.getByText("Iniciar Entrenamiento Libre")).toBeTruthy();
    // sin gimnasio no hay QR: en su lugar se le invita a unirse a uno
    expect(screen.getByText(/Aún no tienes gimnasio/)).toBeTruthy();
    expect(screen.queryByText("Tus clases reservadas")).toBeNull();
    expect(screen.queryByText("Membresía")).toBeNull();
    expect(client.memberships).not.toHaveBeenCalled();
    expect(client.qr).not.toHaveBeenCalled();
    expect(client.bookings).not.toHaveBeenCalled();
  });

  it("Entrenar oculta la pestaña de clases", async () => {
    mount(api(), <TrainScreen />);
    expect(await screen.findByText("Mis rutinas")).toBeTruthy();
    expect(screen.queryByText("Clases y actividades")).toBeNull();
    expect(screen.getByText("Iniciar Entrenamiento Libre")).toBeTruthy();
  });

  it("un socio de gimnasio sigue viendo su membresía y su QR", async () => {
    const client = api({ me: jest.fn().mockResolvedValue({ ...personalUser, account_type: "gym", gym_plan_tier: "pro" }) });
    mount(client, <HomeScreen />);
    expect(await screen.findByText("Tu código de acceso")).toBeTruthy();
    expect(client.qr).toHaveBeenCalled();
  });
});

describe("Registro en la app", () => {
  it("crea una cuenta independiente y entra directamente", async () => {
    const register = jest.fn().mockResolvedValue(personalUser);
    const login = jest.fn().mockResolvedValue("jwt-nuevo");
    const client = api({ register, login });
    jest.spyOn(tokenStore, "get").mockResolvedValue(null);
    mount(client, <LoginScreen />);
    await act(async () => { fireEvent.press(await screen.findByText("Crear una cuenta nueva")); });
    expect(screen.getByText(/sin necesidad de gimnasio/)).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText("Nombre"), "Ana");
    fireEvent.changeText(screen.getByLabelText("Apellidos"), "López");
    fireEvent.changeText(screen.getByLabelText("Correo electrónico"), "ana@example.com");
    fireEvent.changeText(screen.getByLabelText("Contraseña"), "clave-larga-segura-1");
    fireEvent.press(screen.getByRole("checkbox", { name: /Acepto los términos y condiciones/ }));
    await act(async () => { fireEvent.press(screen.getByText("Crear cuenta")); });
    await waitFor(() => expect(register).toHaveBeenCalledWith({ email: "ana@example.com", password: "clave-larga-segura-1", first_name: "Ana", last_name: "López" }));
    await waitFor(() => expect(login).toHaveBeenCalledWith("ana@example.com", "clave-larga-segura-1"));
  });

  it("exige contraseña de al menos 12 caracteres para crear la cuenta", async () => {
    const register = jest.fn();
    jest.spyOn(tokenStore, "get").mockResolvedValue(null);
    mount(api({ register }), <LoginScreen />);
    await act(async () => { fireEvent.press(await screen.findByText("Crear una cuenta nueva")); });
    fireEvent.changeText(screen.getByLabelText("Nombre"), "Ana");
    fireEvent.changeText(screen.getByLabelText("Apellidos"), "López");
    fireEvent.changeText(screen.getByLabelText("Correo electrónico"), "ana@example.com");
    fireEvent.changeText(screen.getByLabelText("Contraseña"), "corta");
    await act(async () => { fireEvent.press(screen.getByText("Crear cuenta")); });
    expect(register).not.toHaveBeenCalled();
  });
});
