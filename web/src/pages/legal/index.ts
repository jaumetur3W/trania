import type { ComponentType } from "react";
import Credits from "./Credits";
import DataSecurity from "./DataSecurity";
import Privacy from "./Privacy";
import ProcessorAgreement from "./ProcessorAgreement";
import Terms from "./Terms";

/** Ruta (sin la base de la app) → documento legal. Son públicas: se leen sin cuenta. */
export const LEGAL_ROUTES: Record<string, ComponentType> = {
  "/terminos": Terms,
  "/privacidad": Privacy,
  "/seguridad-datos": DataSecurity,
  "/encargo-tratamiento": ProcessorAgreement,
};

/** Páginas públicas: los documentos legales y los créditos (no son un documento legal: sin versión ni navegación legal). */
export const PUBLIC_ROUTES: Record<string, ComponentType> = { ...LEGAL_ROUTES, "/creditos": Credits };
