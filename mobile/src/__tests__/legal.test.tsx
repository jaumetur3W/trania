import { NavigationContainer } from "@react-navigation/native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Share } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { BrandProvider, DEFAULT_BRAND } from "../brand";
import { LEGAL_VERSION, legalUrl } from "../lib/legal";
import { tokenStore } from "../lib/tokenStore";
import { LoginScreen } from "../screens/Login";
import { PrivacyCard } from "../screens/PrivacyCard";
import { SessionProvider } from "../session";
import type { ApiClient } from "../api";

jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn().mockResolvedValue({ type: "dismiss" }) }));

const user = {
  id: "u-1", email: "yo@example.com", first_name: "Ana", last_name: "López", role: "MEMBER", permissions: [],
  gym_plan_tier: "personal", account_type: "personal", gym_plan_features: [],
};
const api = (over: Record<string, unknown> = {}): ApiClient => ({
  me: jest.fn().mockResolvedValue(user), myBranding: jest.fn().mockResolvedValue(DEFAULT_BRAND), setToken: jest.fn(), ...over,
} as unknown as ApiClient);

const mount = (client: ApiClient, ui: React.ReactElement) =>
  render(
    <NavigationContainer>
      <SessionProvider client={client}>
        <BrandProvider initialBrand={DEFAULT_BRAND}>{ui}</BrandProvider>
      </SessionProvider>
    </NavigationContainer>
  );

beforeEach(() => { (WebBrowser.openBrowserAsync as jest.Mock).mockClear(); });

describe("registro: términos y política de privacidad", () => {
  const fill = async (client: ApiClient) => {
    jest.spyOn(tokenStore, "get").mockResolvedValue(null);
    mount(client, <LoginScreen />);
    await act(async () => { fireEvent.press(await screen.findByText("Crear una cuenta nueva")); });
    fireEvent.changeText(screen.getByLabelText("Nombre"), "Ana");
    fireEvent.changeText(screen.getByLabelText("Apellidos"), "López");
    fireEvent.changeText(screen.getByLabelText("Correo electrónico"), "ana@example.com");
    fireEvent.changeText(screen.getByLabelText("Contraseña"), "clave-larga-segura-1");
  };
  const box = () => screen.getByRole("checkbox", { name: /Acepto los términos y condiciones y la política de privacidad/ });

  it("sin marcar la casilla no se crea la cuenta; marcada, sí", async () => {
    const register = jest.fn().mockResolvedValue(user);
    const login = jest.fn().mockResolvedValue("jwt");
    await fill(api({ register, login }));
    expect(box().props.accessibilityState).toMatchObject({ checked: false });
    await act(async () => { fireEvent.press(screen.getByText("Crear cuenta")); });
    expect(register).not.toHaveBeenCalled();

    fireEvent.press(box());
    expect(box().props.accessibilityState).toMatchObject({ checked: true });
    await act(async () => { fireEvent.press(screen.getByText("Crear cuenta")); });
    await waitFor(() => expect(register).toHaveBeenCalledTimes(1));
  });

  it("los términos y la privacidad se abren en el navegador integrado, desde el registro y desde el pie", async () => {
    await fill(api());
    fireEvent.press(screen.getByText("términos y condiciones"));
    expect(WebBrowser.openBrowserAsync).toHaveBeenLastCalledWith(legalUrl("/terminos"));
    fireEvent.press(screen.getByText("política de privacidad"));
    expect(WebBrowser.openBrowserAsync).toHaveBeenLastCalledWith(legalUrl("/privacidad"));
    fireEvent.press(screen.getByText("Seguridad y tratamiento de datos"));
    expect(WebBrowser.openBrowserAsync).toHaveBeenLastCalledWith(legalUrl("/seguridad-datos"));
  });

  it("la versión de los textos es la misma que la del servidor y la web", () => {
    expect(LEGAL_VERSION).toBe("2026-11-27.2");
  });
});

describe("Perfil → Privacidad y cuenta", () => {
  beforeEach(() => { jest.spyOn(tokenStore, "get").mockResolvedValue("jwt"); });

  it("descarga los datos con el menú de compartir", async () => {
    const exportMyData = jest.fn().mockResolvedValue({ member: { first_name: "Ana" } });
    const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" } as never);
    mount(api({ exportMyData }), <PrivacyCard />);
    fireEvent.press(await screen.findByText("Descargar mis datos"));
    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(String((share.mock.calls[0][0] as { message: string }).message)).toContain('"first_name": "Ana"');
  });

  it("eliminar la cuenta pide escribir ELIMINAR, la suprime y cierra la sesión", async () => {
    const deleteMyAccount = jest.fn().mockResolvedValue({ status: "anonymized" });
    const client = api({ deleteMyAccount });
    mount(client, <PrivacyCard />);
    fireEvent.press(await screen.findByText("Eliminar mi cuenta"));
    expect(screen.getByText(/No se puede deshacer/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Eliminar definitivamente" }).props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent.changeText(screen.getByLabelText("Confirmación para eliminar la cuenta"), "eliminar");
    await act(async () => { fireEvent.press(screen.getByText("Eliminar definitivamente")); });
    await waitFor(() => expect(deleteMyAccount).toHaveBeenCalled());
    await waitFor(() => expect(client.setToken).toHaveBeenCalledWith(null));     // sesión cerrada
  });

  it("si falla se explica y la sesión sigue abierta; cancelar vuelve atrás", async () => {
    const deleteMyAccount = jest.fn().mockRejectedValue(new Error("Tu cuenta no está vinculada a ninguna ficha de socio"));
    const client = api({ deleteMyAccount });
    mount(client, <PrivacyCard />);
    fireEvent.press(await screen.findByText("Eliminar mi cuenta"));
    fireEvent.changeText(screen.getByLabelText("Confirmación para eliminar la cuenta"), "ELIMINAR");
    await act(async () => { fireEvent.press(screen.getByText("Eliminar definitivamente")); });
    expect(await screen.findByText(/no está vinculada a ninguna ficha/)).toBeTruthy();
    expect(client.setToken).not.toHaveBeenCalledWith(null);
    fireEvent.press(screen.getByText("Cancelar"));
    expect(screen.getByText("Eliminar mi cuenta")).toBeTruthy();
  });
});
