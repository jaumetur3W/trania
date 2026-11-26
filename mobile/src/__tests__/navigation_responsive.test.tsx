import { render, fireEvent, waitFor } from "@testing-library/react-native";
import { SegmentedNav } from "../ui/SegmentedNav";
import { BrandProvider, DEFAULT_BRAND } from "../brand";
import { ProgressScreen } from "../screens/Progress";
import { ProfileScreen } from "../screens/Profile";
import { HomeScreen } from "../screens/Home";
import { TrainScreen } from "../screens/Train";
import { SessionProvider } from "../session";
import { tokenStore } from "../lib/tokenStore";
import { NavigationContainer } from "@react-navigation/native";

const mockApi: any = {
  me: jest.fn().mockResolvedValue({ id: "u-1", email: "socio@gym.com", first_name: "Carlos", last_name: "Socio", role: "MEMBER" }),
  member: jest.fn().mockResolvedValue({ id: "m-1", status: "active", joined_at: "2026-01-15T10:00:00Z", phone: "600123456" }),
  photo: jest.fn().mockResolvedValue(null),
  memberships: jest.fn().mockResolvedValue([{ id: "ms-1", plan_id: "p-1", status: "active", category: "gym", start_date: "2026-01-01", end_date: "2026-12-31" }]),
  plans: jest.fn().mockResolvedValue([{ id: "p-1", name: "Pase Anual", category: "gym", price_cents: 36000, currency: "EUR", duration_days: 365, is_active: true }]),
  bookings: jest.fn().mockResolvedValue([]),
  schedules: jest.fn().mockResolvedValue([]),
  classes: jest.fn().mockResolvedValue([]),
  qr: jest.fn().mockResolvedValue({ access_code: "QR-12345" }),
  dailyCheckin: jest.fn().mockResolvedValue(null),
  currentWorkout: jest.fn().mockResolvedValue(null),
  workoutPlans: jest.fn().mockResolvedValue([]),
  records: jest.fn().mockResolvedValue([
    { exercise_id: "ex-1", exercise_name: "Press de banca", kind: "est_1rm", value: 100, reps: 5, weight_kg: 85, achieved_at: "2026-02-10T11:00:00Z" }
  ]),
  recommendations: jest.fn().mockResolvedValue([]),
  workoutHistory: jest.fn().mockResolvedValue([]),
  bodySummary: jest.fn().mockResolvedValue({ latest: { weight_kg: 78.5 }, est_body_fat_pct: 16.2, bmi: 23.8 }),
  measurements: jest.fn().mockResolvedValue([{ id: "meas-1", measured_on: "2026-02-10", weight_kg: 78.5 }]),
  sportProfile: jest.fn().mockResolvedValue({ goal: "hypertrophy", experience_level: "intermediate", days_per_week: 4, session_minutes: 60, equipment: ["barbell"], limitations: [] }),
  exercisesCatalog: jest.fn().mockResolvedValue([
    { id: "ex-1", name: "Press de banca", primary_muscle: "chest", secondary_muscles: ["triceps"], equipment: ["barbell"], movement_pattern: "push" }
  ]),
  myBranding: jest.fn().mockResolvedValue(DEFAULT_BRAND),
  setToken: jest.fn(),
};

beforeEach(() => {
  jest.spyOn(tokenStore, "get").mockResolvedValue("dummy-jwt-token");
});

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <NavigationContainer>
      <SessionProvider client={mockApi}>
        <BrandProvider initialBrand={DEFAULT_BRAND}>
          {ui}
        </BrandProvider>
      </SessionProvider>
    </NavigationContainer>
  );
}

describe("Reorganización de la Navegación y Responsive Móvil", () => {
  test("SegmentedNav renderiza los apartados y permite conmutar", () => {
    const onChange = jest.fn();
    const items = [
      { key: "tab1", label: "Pestaña Uno" },
      { key: "tab2", label: "Pestaña Dos" },
    ];
    const { getByText } = render(
      <BrandProvider initialBrand={DEFAULT_BRAND}>
        <SegmentedNav items={items} activeKey="tab1" onChange={onChange} />
      </BrandProvider>
    );

    expect(getByText("Pestaña Uno")).toBeTruthy();
    expect(getByText("Pestaña Dos")).toBeTruthy();

    fireEvent.press(getByText("Pestaña Dos"));
    expect(onChange).toHaveBeenCalledWith("tab2");
  });

  test("HomeScreen renderiza accesos directos únicos a subapartados y entrenamiento libre", async () => {
    const { getByText, findByText } = renderWithProviders(<HomeScreen />);
    expect(await findByText(/Hola, Carlos/i)).toBeTruthy();
    expect(getByText("Clases")).toBeTruthy();
    expect(getByText("Medidas")).toBeTruthy();
    expect(getByText("Recuperación")).toBeTruthy();
    expect(getByText("Ejercicios")).toBeTruthy();
    expect(getByText("Iniciar Entrenamiento Libre")).toBeTruthy();
  });

  test("ProgressScreen incluye subapartados y renderiza registros de marcas", async () => {
    const { getByText, findByText } = renderWithProviders(<ProgressScreen />);
    expect(await findByText("Evolución y Marcas")).toBeTruthy();
    expect(getByText("Medidas corporales")).toBeTruthy();
    expect(getByText("Recuperación")).toBeTruthy();
    expect(await findByText("Press de banca")).toBeTruthy();
  });

  test("TrainScreen incluye subapartados (Mis rutinas, Clases, Catálogo)", async () => {
    const { getByText, findByText } = renderWithProviders(<TrainScreen />);
    expect(await findByText("Mis rutinas")).toBeTruthy();
    expect(getByText("Clases y actividades")).toBeTruthy();
    expect(getByText("Catálogo ejercicios")).toBeTruthy();
  });

  test("ProfileScreen incluye subapartados (Mi cuenta, Membresía y Pagos, Perfil deportivo)", async () => {
    const { getByText, findByText } = renderWithProviders(<ProfileScreen />);
    expect(await findByText("Mi cuenta")).toBeTruthy();
    expect(getByText("Membresía y Pagos")).toBeTruthy();
    expect(getByText("Perfil deportivo")).toBeTruthy();
  });
});
