import { WEB_URL } from "../config";

/** Versión de los textos legales. Debe coincidir con web/src/legal/entity.ts y backend/app/core/legal.py. */
export const LEGAL_VERSION = "2026-11-27.2";

/** Los documentos viven en la web (única fuente de verdad); la app los abre en el navegador integrado. */
export const LEGAL_LINKS = [
  { key: "terms", label: "Términos y condiciones", path: "/terminos" },
  { key: "privacy", label: "Política de privacidad", path: "/privacidad" },
  { key: "security", label: "Seguridad y tratamiento de datos", path: "/seguridad-datos" },
] as const;

export const legalUrl = (path: string) => `${WEB_URL}${path}`;

/** Palabra que hay que escribir para confirmar la eliminación de la cuenta (igual que en la web). */
export const DELETE_WORD = "ELIMINAR";
