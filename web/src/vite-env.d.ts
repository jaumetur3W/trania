/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** app | admin: superficie compilada (vacío = una sola app que decide por rol, para desarrollo) */
  readonly VITE_SURFACE?: "app" | "admin";
  /** URL pública del panel de administración (para redirigir a quien entra en la app) */
  readonly VITE_ADMIN_URL?: string;
  /** URL pública de la app de clientes y trabajadores (para redirigir a quien entra en el panel) */
  readonly VITE_APP_URL?: string;
}
