import { fireEvent, render, screen } from "@testing-library/react-native";
import { Alert, Badge, Button, ProgressBar, StatCard } from "../ui";
import { buildProfileInput } from "../screens/Train";
import { validatePhoto } from "../screens/Profile";

describe("componentes UI", () => {
  it("Button tiene rol, etiqueta y dispara onPress", () => {
    const onPress = jest.fn();
    render(<Button onPress={onPress}>Reservar</Button>);
    const btn = screen.getByRole("button", { name: "Reservar" });
    fireEvent.press(btn);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
  it("Button deshabilitado/ocupado no dispara onPress", () => {
    const onPress = jest.fn();
    render(<Button busy onPress={onPress}>Guardar</Button>);
    fireEvent.press(screen.getByRole("button"));
    expect(onPress).not.toHaveBeenCalled();
  });
  it("StatCard muestra etiqueta, valor y pista", () => {
    render(<StatCard label="Días restantes" value={19} hint="hasta el 8 dic" />);
    expect(screen.getByText("19")).toBeTruthy();
    expect(screen.getByLabelText("Días restantes: 19. hasta el 8 dic")).toBeTruthy();
  });
  it("ProgressBar expone el valor accesible", () => {
    render(<ProgressBar label="Periodo" value={11} max={30} />);
    const bar = screen.getByRole("progressbar", { name: "Periodo" });
    expect(bar.props.accessibilityValue).toMatchObject({ min: 0, max: 30, now: 11 });
  });
  it("Badge y Alert renderizan su texto", () => {
    render(<><Badge tone="success">Reservada</Badge><Alert tone="danger">Fallo</Alert></>);
    expect(screen.getByText("Reservada")).toBeTruthy();
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});

describe("validaciones de formulario", () => {
  const base = { goal: "strength", experience_level: "beginner", days_per_week: "3", session_minutes: "60", equipment: ["barbell"], limitations: [], limitations_note: "", height_cm: "", weight_kg: "", sports_history: "", consent: true };
  it("exige consentimiento explícito", () => {
    expect(buildProfileInput({ ...base, consent: false })).toMatchObject({ ok: false });
  });
  it("construye el cuerpo con health_data_consent:true y nulos para vacíos", () => {
    const r = buildProfileInput({ ...base, height_cm: "180,5" });
    expect(r).toMatchObject({ ok: true, body: { height_cm: 180.5, weight_kg: null, limitations_note: null, health_data_consent: true, days_per_week: 3 } });
  });
  it("rechaza rangos inválidos", () => {
    expect(buildProfileInput({ ...base, days_per_week: "9" })).toMatchObject({ ok: false });
    expect(buildProfileInput({ ...base, weight_kg: "10" })).toMatchObject({ ok: false });
  });
  it("valida foto: tipo y 2 MB", () => {
    expect(validatePhoto({ uri: "file:///a.jpg", mimeType: "image/jpeg", fileSize: 1000 })).toBeNull();
    expect(validatePhoto({ uri: "file:///a.gif", mimeType: "image/gif" })).toMatch(/Formato/);
    expect(validatePhoto({ uri: "file:///a.png", mimeType: "image/png", fileSize: 3 * 1024 * 1024 })).toMatch(/2 MB/);
  });
});
