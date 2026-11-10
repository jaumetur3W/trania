import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Branding } from "./api";
import { useSession } from "./session";
import { color } from "./theme/tokens";

export const DEFAULT_BRAND: Branding = {
  gym_id: "",
  is_active: false,
  brand_name: "TranIA",
  short_name: "TranIA",
  logo_url: null,
  logo_dark_url: null,
  logo_light_url: null,
  icon_url: null,
  welcome_image_url: null,
  primary_color: color.primary,
  secondary_color: color.secondary,
  accent_color: "#FF9F43",
  background_color: color.background,
  surface_color: color.surface,
  text_primary_color: color["text-primary"],
  text_secondary_color: color["text-secondary"],
  button_primary_color: color.primary,
  button_primary_text_color: color["primary-contrast"],
  welcome_title: "TranIA Performance",
  welcome_subtitle: "Entrenamiento inteligente y alto rendimiento",
};

export interface BrandTheme {
  brand: Branding;
  colors: {
    primary: string;
    secondary: string;
    accent: string;
    background: string;
    surface: string;
    text: string;
    muted: string;
    button: string;
    buttonText: string;
    border: string;
  };
  brandName: string;
  logoUrl: string | null;
  refreshBrand: () => Promise<void>;
}

const BrandContext = createContext<BrandTheme | null>(null);

function makeTheme(b: Branding, refresh: () => Promise<void> = async () => {}): BrandTheme {
  const active = b.is_active;
  return {
    brand: b,
    colors: {
      primary: active && b.primary_color ? b.primary_color : color.primary,
      secondary: active && b.secondary_color ? b.secondary_color : color.secondary,
      accent: active && b.accent_color ? b.accent_color : "#FF9F43",
      background: active && b.background_color ? b.background_color : color.background,
      surface: active && b.surface_color ? b.surface_color : color.surface,
      text: active && b.text_primary_color ? b.text_primary_color : color["text-primary"],
      muted: active && b.text_secondary_color ? b.text_secondary_color : color["text-secondary"],
      button: active && b.button_primary_color ? b.button_primary_color : (active && b.primary_color ? b.primary_color : color.primary),
      buttonText: active && b.button_primary_text_color ? b.button_primary_text_color : color["primary-contrast"],
      border: color.border,
    },
    brandName: (active && (b.brand_name || b.short_name)) ? (b.brand_name || b.short_name)! : "TranIA",
    logoUrl: active ? (b.logo_url || b.logo_dark_url || b.icon_url) : null,
    refreshBrand: refresh,
  };
}

export function BrandProvider({ children, initialBrand }: { children: ReactNode; initialBrand?: Branding }) {
  const [brand, setBrand] = useState<Branding>(initialBrand ?? DEFAULT_BRAND);
  let sessionApi: any = null;
  let sessionStatus = "loading";

  try {
    const session = useSession();
    sessionApi = session.api;
    sessionStatus = session.state.status;
  } catch {
    // Si se monta fuera de SessionProvider
  }

  const refreshBrand = useCallback(async () => {
    if (!sessionApi || sessionStatus !== "in") return;
    try {
      const data = await sessionApi.myBranding();
      if (data) {
        setBrand(data);
      }
    } catch {
      // Si falla, conserva DEFAULT_BRAND
    }
  }, [sessionApi, sessionStatus]);

  useEffect(() => {
    if (sessionStatus === "in") {
      void refreshBrand();
    } else if (sessionStatus === "out") {
      setBrand(DEFAULT_BRAND);
    }
  }, [sessionStatus, refreshBrand]);

  const value = useMemo(() => makeTheme(brand, refreshBrand), [brand, refreshBrand]);

  return <BrandContext.Provider value={value}>{children}</BrandContext.Provider>;
}

export function useBrand(): BrandTheme {
  const ctx = useContext(BrandContext);
  if (!ctx) {
    return makeTheme(DEFAULT_BRAND);
  }
  return ctx;
}
