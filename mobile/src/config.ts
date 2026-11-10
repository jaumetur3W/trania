/** URL base del API (se inyecta en build por Expo desde EXPO_PUBLIC_API_URL). */
export const API_URL: string = (process.env.EXPO_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");
