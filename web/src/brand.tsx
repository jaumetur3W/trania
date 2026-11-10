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
