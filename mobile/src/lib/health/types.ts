/** Tipos de dato sincronizables. Deben coincidir con `KINDS` del backend (healthsync/schemas.py). */
export type HealthKind =
  | "weight_kg" | "body_fat_pct" | "lean_mass_kg" | "body_water_pct"
  | "sleep_hours" | "resting_hr" | "hrv_ms"
  | "steps" | "active_kcal"
  | "calories" | "protein_g" | "carbs_g" | "fat_g" | "fiber_g" | "water_ml";

export type HealthCategory = "body" | "recovery" | "activity" | "nutrition";
export type HealthSource = "healthkit" | "health_connect";

export const KIND_CATEGORY: Record<HealthKind, HealthCategory> = {
  weight_kg: "body", body_fat_pct: "body", lean_mass_kg: "body", body_water_pct: "body",
  sleep_hours: "recovery", resting_hr: "recovery", hrv_ms: "recovery",
  steps: "activity", active_kcal: "activity",
  calories: "nutrition", protein_g: "nutrition", carbs_g: "nutrition", fat_g: "nutrition", fiber_g: "nutrition", water_ml: "nutrition",
};

export const CATEGORY_LABELS: Record<HealthCategory, { title: string; hint: string }> = {
  body: { title: "Composición corporal", hint: "Peso, % graso y masa magra (básculas inteligentes)" },
  recovery: { title: "Sueño y recuperación", hint: "Horas de sueño, pulso en reposo y variabilidad (HRV)" },
  activity: { title: "Actividad diaria", hint: "Pasos y calorías activas" },
  nutrition: { title: "Nutrición", hint: "Calorías y macros de MyFitnessPal, Cronometer, Yazio…" },
};
export const CATEGORIES = Object.keys(CATEGORY_LABELS) as HealthCategory[];

/** Valor diario agregado, listo para enviar al backend. */
export interface DailySample {
  kind: HealthKind;
  day: string; // YYYY-MM-DD en hora local del usuario
  value: number;
  source: HealthSource;
  device?: string | null;
}

export interface HealthProvider {
  id: HealthSource;
  /** ¿Existe el servicio de salud en este dispositivo (y está instalada la librería nativa)? */
  available(): Promise<boolean>;
  /** Pide permiso de lectura de las categorías indicadas. true si el sistema lo concedió. */
  requestAccess(categories: HealthCategory[]): Promise<boolean>;
  /** Lee y agrega por día desde `sinceDay` (incluido). Un fallo en un tipo no debe tumbar el resto. */
  read(categories: HealthCategory[], sinceDay: string): Promise<DailySample[]>;
}
