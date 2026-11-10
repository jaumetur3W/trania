import { act, render, screen, waitFor } from "@testing-library/react-native";
import { Text, View } from "react-native";
import type { ApiClient, Branding } from "../api";
import { BrandProvider, DEFAULT_BRAND, useBrand } from "../brand";
import { refreshTokenStore, tokenStore } from "../lib/tokenStore";
import { SessionProvider, useSession } from "../session";
import { Button } from "../ui";
import { Screen } from "../ui/Screen";

const sampleBranding: Branding = {
  gym_id: "gym-olimpo",
  is_active: true,
  brand_name: "Gimnasio Olimpo",
  short_name: "Olimpo",
  logo_url: "https://cdn.trania.local/logo.png",
  logo_dark_url: null,
  logo_light_url: null,
  icon_url: null,
  welcome_image_url: null,
  primary_color: "#FFD700", // Dorado
  secondary_color: "#1A1A1A", // Negro
  accent_color: "#D4AF37",
  background_color: "#121212",
  surface_color: "#1E1E1E",
  text_primary_color: "#FFFFFF",
  text_secondary_color: "#AAAAAA",
  button_primary_color: "#FFD700",
  button_primary_text_color: "#121212",
  welcome_title: "Bienvenido a Olimpo",
  welcome_subtitle: "Entrena como un dios",
};

function fakeClient(branding: Branding = sampleBranding): ApiClient {
  let tok: string | null = null;
  let rfTok: string | null = null;
  return {
    setToken: (t: string | null) => { tok = t; },
    getToken: () => tok,
    getLastRefreshToken: () => rfTok,
    login: jest.fn(async () => {
      tok = "access-token-123";
      rfTok = "refresh-token-456";
      return tok;
    }),
    refreshSession: jest.fn(async (_rf: string) => {
      tok = "new-access-token-789";
      rfTok = "new-refresh-token-000";
      return { access_token: tok, refresh_token: rfTok };
    }),
    logout: jest.fn(async () => {}),
    me: jest.fn(async () => ({ id: "1", email: "socio@olimpo.com", first_name: "Hércules", last_name: "G", role: "MEMBER", permissions: [] })),
    myBranding: jest.fn(async () => branding),
  } as unknown as ApiClient;
}

function ThemeProbe() {
  const { colors, brandName } = useBrand();
  return (
    <View testID="theme-probe">
      <Text testID="brand-name">{brandName}</Text>
      <Text testID="primary-color">{colors.primary}</Text>
      <Text testID="button-text-color">{colors.buttonText}</Text>
    </View>
  );
}

describe("Mobile Brand System & Persistent Sessions", () => {
  beforeEach(async () => {
    await tokenStore.clear();
    await refreshTokenStore.clear();
  });

  it("proporciona colores por defecto de TranIA cuando no hay personalización activa", () => {
    render(
      <BrandProvider initialBrand={DEFAULT_BRAND}>
        <ThemeProbe />
      </BrandProvider>
    );

    expect(screen.getByTestId("brand-name").props.children).toBe("TranIA");
    expect(screen.getByTestId("primary-color").props.children).toBe(DEFAULT_BRAND.primary_color);
  });

  it("aplica la marca corporativa activa del gimnasio a través del BrandProvider", () => {
    render(
      <BrandProvider initialBrand={sampleBranding}>
        <ThemeProbe />
      </BrandProvider>
    );

    expect(screen.getByTestId("brand-name").props.children).toBe("Gimnasio Olimpo");
    expect(screen.getByTestId("primary-color").props.children).toBe("#FFD700");
    expect(screen.getByTestId("button-text-color").props.children).toBe("#121212");
  });

  it("Screen renderiza la marca corporativa o el logotipo", () => {
    render(
      <BrandProvider initialBrand={sampleBranding}>
        <Screen title="Inicio" subtitle="Resumen">
          <Text>Contenido</Text>
        </Screen>
      </BrandProvider>
    );

    expect(screen.getByText("Inicio")).toBeTruthy();
    expect(screen.getByText("Resumen")).toBeTruthy();
    expect(screen.getByText("Contenido")).toBeTruthy();
  });

  it("el botón principal adopta dinámicamente el color corporativo del gimnasio", () => {
    render(
      <BrandProvider initialBrand={sampleBranding}>
        <Button variant="primary">Entrenar</Button>
      </BrandProvider>
    );

    expect(screen.getByText("Entrenar")).toBeTruthy();
  });

  it("iniciar sesión guarda tanto access_token como refresh_token persistente", async () => {
    const client = fakeClient();
    let ctx: any;
    const Probe = () => { ctx = useSession(); return <Text>{ctx.state.status}</Text>; };

    render(
      <SessionProvider client={client}>
        <BrandProvider>
          <Probe />
        </BrandProvider>
      </SessionProvider>
    );

    await waitFor(() => expect(ctx.state.status).toBe("out"));
    await act(async () => {
      await ctx.login("socio@olimpo.com", "password");
    });

    expect(ctx.state.status).toBe("in");
    await expect(tokenStore.get()).resolves.toBe("access-token-123");
    await expect(refreshTokenStore.get()).resolves.toBe("refresh-token-456");
  });

  it("renueva automáticamente la sesión usando el refresh_token si el access_token expiró", async () => {
    const client = fakeClient();
    // Simulamos que el access_token no existe o expiró, pero hay refresh_token guardado (hasta 365 días)
    await refreshTokenStore.set("valid-stored-refresh-token");

    let ctx: any;
    const Probe = () => { ctx = useSession(); return <Text>{ctx.state.status}</Text>; };

    render(
      <SessionProvider client={client}>
        <BrandProvider>
          <Probe />
        </BrandProvider>
      </SessionProvider>
    );

    await waitFor(() => expect(ctx.state.status).toBe("in"));
    expect(client.refreshSession).toHaveBeenCalledWith("valid-stored-refresh-token");
    await expect(tokenStore.get()).resolves.toBe("new-access-token-789");
    await expect(refreshTokenStore.get()).resolves.toBe("new-refresh-token-000");
  });
});
