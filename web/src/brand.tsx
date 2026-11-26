import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, type Branding } from "./api";
import { useAuth } from "./auth";

export const DEFAULT_BRAND: Branding = {
  name: "TranIA",
  short_name: "TranIA",
  logo_url: null,
  logo_dark_url: null,
  logo_light_url: null,
  icon_url: null,
  welcome_image_url: null,
  welcome_title: "TranIA Platform",
  welcome_subtitle: "Gestión deportiva de alto rendimiento y entrenamiento inteligente",
  primary_color: "#B7F529",
  secondary_color: "#27B5E8",
  accent_color: "#B7F529",
  background_color: "#101418",
  surface_color: "#17232D",
  surface_raised_color: "#1E2D39",
  border_color: "#2A3A47",
  text_primary_color: "#F4F7F8",
  text_secondary_color: "#87939C",
  button_primary_color: "#B7F529",
  button_primary_text_color: "#101418",
  is_active: true,
  is_custom: false,
};

interface BrandContextType {
  brand: Branding;
  loading: boolean;
  isCustom: boolean;
  refreshBrand: () => Promise<void>;
  previewBrand: (b: Branding | null) => void;
}

const BrandCtx = createContext<BrandContextType | null>(null);

export function applyBrandToCssVars(b: Branding) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.style.setProperty("--color-primary", b.primary_color);
  root.style.setProperty("--color-secondary", b.secondary_color);
  root.style.setProperty("--color-background", b.background_color);
  root.style.setProperty("--color-surface", b.surface_color);
  root.style.setProperty("--color-surface-raised", b.surface_raised_color);
  root.style.setProperty("--color-border", b.border_color);
  root.style.setProperty("--color-text-primary", b.text_primary_color);
  root.style.setProperty("--color-text-secondary", b.text_secondary_color);
  root.style.setProperty("--color-primary-contrast", b.button_primary_text_color);

  // Tamaños y estilos geométricos (White Label)
  const extra = b.extra_settings || {};
  const radiusMode = extra.border_radius || "rounded";
  if (radiusMode === "sharp") {
    root.style.setProperty("--radius-sm", "2px");
    root.style.setProperty("--radius-md", "4px");
    root.style.setProperty("--radius-lg", "6px");
    root.style.setProperty("--radius-xl", "8px");
    root.style.setProperty("--radius-pill", "8px");
  } else if (radiusMode === "pill") {
    root.style.setProperty("--radius-sm", "10px");
    root.style.setProperty("--radius-md", "16px");
    root.style.setProperty("--radius-lg", "22px");
    root.style.setProperty("--radius-xl", "30px");
    root.style.setProperty("--radius-pill", "999px");
  } else {
    // rounded (estándar moderno)
    root.style.setProperty("--radius-sm", "8px");
    root.style.setProperty("--radius-md", "12px");
    root.style.setProperty("--radius-lg", "16px");
    root.style.setProperty("--radius-xl", "24px");
    root.style.setProperty("--radius-pill", "999px");
  }

  const logoSize = extra.logo_size || "md";
  const logoH = logoSize === "sm" ? "28px" : logoSize === "lg" ? "52px" : "38px";
  root.style.setProperty("--brand-logo-height", logoH);

  const fontFam = extra.font_family || "archivo";   // «space_grotesk» (valor guardado antes) equivale al por defecto
  if (fontFam === "inter") {
    root.style.setProperty("--font-heading", "'Inter Variable', 'Inter', system-ui, sans-serif");
  } else if (fontFam === "system") {
    root.style.setProperty("--font-heading", "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif");
  } else {
    root.style.setProperty("--font-heading", "'Archivo Variable', 'Archivo', system-ui, sans-serif");
  }
}

export function BrandProvider({ children }: { children: ReactNode }) {
  const { me, gymId } = useAuth();
  const [brand, setBrand] = useState<Branding>(DEFAULT_BRAND);
  const [loading, setLoading] = useState<boolean>(true);
  const [preview, setPreview] = useState<Branding | null>(null);

  const activeGymId = gymId || me?.gym_id;

  const refreshBrand = useCallback(async () => {
    try {
      const data = await api.branding.get(activeGymId || undefined);
      setBrand(data);
      if (!preview) {
        applyBrandToCssVars(data);
      }
    } catch {
      setBrand(DEFAULT_BRAND);
      if (!preview) {
        applyBrandToCssVars(DEFAULT_BRAND);
      }
    } finally {
      setLoading(false);
    }
  }, [activeGymId, preview]);

  useEffect(() => {
    void refreshBrand();
  }, [refreshBrand]);

  const previewBrand = useCallback(
    (b: Branding | null) => {
      setPreview(b);
      applyBrandToCssVars(b || brand);
    },
    [brand]
  );

  const currentEffectiveBrand = preview || brand;

  return (
    <BrandCtx.Provider
      value={{
        brand: currentEffectiveBrand,
        loading,
        isCustom: currentEffectiveBrand.is_custom,
        refreshBrand,
        previewBrand,
      }}
    >
      {children}
    </BrandCtx.Provider>
  );
}

export function useBrand(): BrandContextType {
  const ctx = useContext(BrandCtx);
  if (!ctx) {
    return {
      brand: DEFAULT_BRAND,
      loading: false,
      isCustom: false,
      refreshBrand: async () => {},
      previewBrand: () => {},
    };
  }
  return ctx;
}
