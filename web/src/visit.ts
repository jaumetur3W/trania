import { API_URL } from "./api";
import { currentSurface, type Surface } from "./surface";

export interface VisitEnv {
  prod: boolean;
  surface: Surface;
  doNotTrack: string | null | undefined;
  globalPrivacyControl: boolean | undefined;
}

/** ¿Se cuenta esta carga de la web? No en desarrollo/pruebas, no en el panel de administración y no si la persona pide
 *  no ser medida («No rastrear» o Global Privacy Control), aunque la medición sea anónima. */
export function shouldCountVisit(env: VisitEnv): boolean {
  if (!env.prod) return false;
  if (env.surface === "admin") return false;
  if (env.doNotTrack === "1" || env.globalPrivacyControl === true) return false;
  return true;
}

/** Suma una visita al contador diario del servidor. Sin cookies, sin almacenamiento en el dispositivo y sin cuerpo:
 *  el servidor solo incrementa un número (no guarda IP ni navegador). Un fallo aquí nunca debe afectar a la app. */
export function countVisit(): void {
  try {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    const env: VisitEnv = {
      prod: import.meta.env.PROD,
      surface: currentSurface(),
      doNotTrack: nav.doNotTrack,
      globalPrivacyControl: nav.globalPrivacyControl,
    };
    if (!shouldCountVisit(env)) return;
    void fetch(`${API_URL}/public/visit`, { method: "POST", keepalive: true, credentials: "omit" }).catch(() => undefined);
  } catch {
    /* medir nunca debe romper la app */
  }
}
