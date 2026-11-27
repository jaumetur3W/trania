/**
 * Datos legales de TranIA que aparecen en los términos, la política de privacidad y la página de seguridad.
 *
 * COMPLETAR ANTES DE PUBLICAR: todo valor entre corchetes «[…]» es un marcador. Mientras quede alguno, las páginas
 * legales muestran un aviso de borrador (y los valores pendientes salen resaltados). Los textos son una base
 * razonable para España/UE, pero deben ser revisados por un profesional jurídico antes del lanzamiento.
 */

/** Versión de los textos. Cámbiala al modificarlos: se guarda con la aceptación de cada persona.
 *  Debe coincidir con backend/app/core/legal.py y mobile/src/lib/legal.ts. */
export const LEGAL_VERSION = "2026-11-27.2";
export const LEGAL_DATE_LABEL = "27 de noviembre de 2026";

export const ENTITY = {
  /** Razón social, o nombre y apellidos si es una persona física. */
  name: "[RAZÓN SOCIAL O NOMBRE Y APELLIDOS DEL TITULAR]",
  taxId: "[NIF / CIF]",
  address: "[DOMICILIO SOCIAL COMPLETO]",
  /** Datos del Registro Mercantil (sociedades). Escribe «No aplica» si el titular es una persona física. */
  registry: "[DATOS DEL REGISTRO MERCANTIL o «No aplica»]",
  email: "[EMAIL DE CONTACTO GENERAL]",
  /** Buzón para ejercer derechos de protección de datos y consultas de privacidad. */
  privacyEmail: "[EMAIL DE PRIVACIDAD, p. ej. privacidad@tudominio]",
  /** Buzón para comunicar vulnerabilidades o incidentes de seguridad. */
  securityEmail: "[EMAIL DE SEGURIDAD, p. ej. seguridad@tudominio]",
  /** Proveedor y región donde se alojan los datos. */
  hosting: "[PROVEEDOR DE ALOJAMIENTO Y PAÍS/REGIÓN DE LOS SERVIDORES]",
} as const;

/** Delegado de protección de datos, si se ha designado (déjalo vacío si no). */
export const DPO = "";

/** Proveedores que tratan datos por cuenta de TranIA (subencargados). Revisa que la lista sea exacta. */
export const SUBPROCESSORS: { name: string; purpose: string; location: string }[] = [
  { name: ENTITY.hosting, purpose: "Alojamiento de la aplicación y de la base de datos", location: "[UBICACIÓN]" },
  { name: "Stripe Payments Europe, Ltd.", purpose: "Procesamiento de pagos con tarjeta (TranIA no almacena datos de tarjeta). Solo si el pago online está activado", location: "Espacio Económico Europeo (Irlanda) y, para algunos servicios, EE. UU. con cláusulas contractuales tipo" },
  { name: "[PROVEEDOR DE ENVÍO DE EMAILS, cuando se active]", purpose: "Envío de correos de cuenta (invitaciones, recuperación de contraseña, avisos)", location: "[UBICACIÓN]" },
];

/** Medidas de seguridad adicionales que el titular confirma que aplica (cifrado en reposo, copias de seguridad, etc.).
 *  Solo se publican las que escribas aquí: no se afirma nada que no esté implementado. */
export const EXTRA_SECURITY_MEASURES: string[] = [];

export const isPlaceholder = (v: string) => v.trim().startsWith("[");
/** true cuando ya no queda ningún marcador por completar. */
export const ENTITY_COMPLETE =
  Object.values(ENTITY).every((v) => !isPlaceholder(v)) && SUBPROCESSORS.every((s) => !isPlaceholder(s.name) && !isPlaceholder(s.location));

export const LEGAL_PAGES = [
  { path: "/terminos", label: "Términos y condiciones" },
  { path: "/privacidad", label: "Política de privacidad" },
  { path: "/seguridad-datos", label: "Seguridad y tratamiento de datos" },
  { path: "/encargo-tratamiento", label: "Contrato de encargo (gimnasios)" },
] as const;
