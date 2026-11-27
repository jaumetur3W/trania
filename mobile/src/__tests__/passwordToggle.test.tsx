import { NavigationContainer } from "@react-navigation/native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { BrandProvider, DEFAULT_BRAND } from "../brand";
import { tokenStore } from "../lib/tokenStore";
import { LoginScreen } from "../screens/Login";
import { SessionProvider } from "../session";
import type { ApiClient } from "../api";

const client = { me: jest.fn(), myBranding: jest.fn().mockResolvedValue(DEFAULT_BRAND), setToken: jest.fn() } as unknown as ApiClient;

describe("acceso: ojo de la contraseña", () => {
  beforeEach(() => { jest.spyOn(tokenStore, "get").mockResolvedValue(null); });

  it("la contraseña empieza oculta; el ojo la muestra y la vuelve a ocultar sin perder lo escrito", async () => {
    render(
      <NavigationContainer>
        <SessionProvider client={client}>
          <BrandProvider initialBrand={DEFAULT_BRAND}><LoginScreen /></BrandProvider>
        </SessionProvider>
      </NavigationContainer>
    );
    const field = () => screen.getByLabelText("Contraseña");
    await act(async () => { fireEvent.changeText(await screen.findByLabelText("Contraseña"), "clave-secreta-1"); });
    expect(field().props.secureTextEntry).toBe(true);

    fireEvent.press(screen.getByLabelText("Mostrar contraseña"));
    expect(field().props.secureTextEntry).toBe(false);
    expect(field().props.value).toBe("clave-secreta-1");
    expect(screen.queryByLabelText("Mostrar contraseña")).toBeNull();

    fireEvent.press(screen.getByLabelText("Ocultar contraseña"));
    expect(field().props.secureTextEntry).toBe(true);
    expect(field().props.value).toBe("clave-secreta-1");
  });
});
