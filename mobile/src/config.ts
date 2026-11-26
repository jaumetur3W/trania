/** URL base del API (se inyecta en build por Expo desde EXPO_PUBLIC_API_URL). */
export const API_URL: string = (process.env.EXPO_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");

/** URL de la web de TranIA (PWA). Por defecto, la del API sin el sufijo /api. */
export const WEB_URL: string = (process.env.EXPO_PUBLIC_WEB_URL || API_URL.replace(/\/api$/, "")).replace(/\/+$/, "");
