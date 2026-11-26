/**
 * Superficies de TranIA: el mismo código se compila en dos aplicaciones distintas.
 *
 *  - `app`   → app de clientes y trabajadores (PWA móvil; empaquetable con Capacitor para App Store / Play Store).
 *  - `admin` → panel de administración (PWA + escritorio Electron, `.exe`).
 *  - `all`   → desarrollo y tests: una sola app que decide por rol (comportamiento histórico).
 *
 * Se elige al compilar con `VITE_SURFACE` (ver scripts `build:app` y `build:admin`).
 */
export type Surface = "app" | "admin" | "all";
export type RealSurface = Exclude<Surface, "all">;

export function currentSurface(): Surface {
  const v = import.meta.env.VITE_SURFACE;
  return v === "app" || v === "admin" ? v : "all";
}

/** Administradores → panel; clientes y trabajadores (entrenadores) → app. */
export function surfaceForRole(role: string): RealSurface {
  return role === "ADMIN" || role === "SUPERADMIN" ? "admin" : "app";
}

/** URL pública de la otra superficie, para redirigir a quien entra en la equivocada. */
export function otherSurfaceUrl(target: RealSurface): string | null {
  const url = target === "admin" ? import.meta.env.VITE_ADMIN_URL : import.meta.env.VITE_APP_URL;
  return url ? String(url) : null;
}

/** Corriendo dentro de un contenedor nativo (Capacitor) o del escritorio (Electron). */
export function runtimeShell(): "electron" | "capacitor" | "browser" {
  const w = globalThis as unknown as { process?: { versions?: { electron?: string } }; Capacitor?: { isNativePlatform?: () => boolean }; traniaDesktop?: unknown };
  if (w.traniaDesktop || w.process?.versions?.electron) return "electron";
  if (w.Capacitor?.isNativePlatform?.()) return "capacitor";
  return "browser";
}
