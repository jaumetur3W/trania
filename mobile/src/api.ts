import { API_URL } from "./config";
import type { buildEditBody } from "./lib/planEdit";
import { LEGAL_VERSION } from "./lib/legal";

export type Role = "SUPERADMIN" | "ADMIN" | "TRAINER" | "MEMBER";
export interface Me {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: Role;
  permissions: string[];
  has_photo?: boolean;
  gym_plan_tier?: "free" | "pro" | "elite" | "personal" | null;
  gym_plan_features?: string[];
  /** personal = entrena por su cuenta sin gimnasio · gym = socio de un gimnasio. */
  account_type?: "personal" | "gym" | null;
}
export interface MemberInfo { id: string; first_name: string; last_name: string; email: string | null; phone: string | null; status: string; joined_at: string }
export type PlanCategory = "access" | "classes" | "addon";
export interface Plan { id: string; name: string; description: string | null; price_cents: number; currency: string; duration_days: number; is_active: boolean; category: PlanCategory }
export interface Membership { id: string; plan_id: string; category: PlanCategory; start_date: string; end_date: string; status: string }
export interface Schedule { id: string; class_id: string; trainer_id: string | null; starts_at: string; ends_at: string; capacity: number; status: string; booked_count: number; waitlist_count: number }
export interface GymClass { id: string; name: string; description?: string | null; duration_minutes?: number }
export interface Booking { id: string; schedule_id: string; status: "booked" | "waitlist" | "cancelled" | string }
export interface Checkout { id: string; status: string; checkout_url: string | null; simulated: boolean; amount_cents: number; currency: string; plan_id?: string }
export interface SportProfile {
  goal: string; experience_level: string; days_per_week: number; session_minutes: number; equipment: string[]; limitations: string[];
  limitations_note: string | null; height_cm: number | null; weight_kg: number | null; sports_history: string | null; health_data_consent_at?: string;
}
export type SportProfileInput = Omit<SportProfile, "health_data_consent_at"> & { health_data_consent: true };
export interface PlanExercise { id?: string; exercise_id?: string; exercise_name: string; primary_muscle?: string; role: string; sets: number; reps_min: number; reps_max: number; rest_seconds: number; rir_target: number; justification?: string | null }
export interface PlanSession { id?: string; day_index: number; weekday?: number | null; name: string; est_minutes: number; exercises: PlanExercise[]; warmup?: WarmupMove[]; cardio?: CardioBlock | null }
export interface WarmupMove { name: string; detail: string }
export interface CardioBlock { minutes: number; intensity: "suave" | "moderada"; how: string; options: string[] }
export interface WorkoutPlan {
  id: string; name: string; goal: string; status: string; generator_version?: string; created_at: string;
  rationale: { code?: string; message: string }[]; warnings: string[]; weekly_sets: Record<string, number>; sessions: PlanSession[];
}
export interface PlanSummary { id: string; name: string; goal: string; status: string; created_at: string }
export interface PhotoFile { uri: string; name: string; type: string }

export interface LoggedSet {
  id: string;
  set_number: number;
  reps: number;
  weight_kg: number;
  rir: number | null;
  rpe: number | null;
  is_warmup: boolean;
  completed_at: string;
  new_records: string[];
  /** Has llegado al objetivo de repeticiones: prueba más peso en la siguiente serie (solo una sugerencia). */
  next_load_hint?: { from_kg: number; to_kg: number; reps_min: number; reps_max: number; message: string } | null;
}
export interface PastSet { reps: number; weight_kg: number; rir: number | null }
export interface LastSession { on: string; sets: PastSet[] }
export interface ExerciseLog {
  id: string;
  exercise_id: string;
  exercise_name: string;
  primary_muscle: string;
  substituted_for_exercise_id: string | null;
  position: number;
  target_sets: number;
  reps_min: number;
  reps_max: number;
  rest_seconds: number;
  rir_target: number;
  sets: LoggedSet[];
  last_session: LastSession | null;
  best: Record<string, number>;
  suggested_weight_kg: number | null;
  suggestion_note: string | null;
  /** Del plan (null en entrenos libres): papel en la sesión y por qué lo eligió el generador. */
  role?: string | null;
  justification?: string | null;
  /** Etiquetas de material de este ejercicio sin servicio en el gimnasio (avería/mantenimiento). */
  equipment_issue?: string[];
}
export interface Recommendation {
  id: string;
  member_id: string;
  exercise_id: string | null;
  exercise_name: string | null;
  kind: string;
  message: string;
  reasons: string[];
  confidence: string;
  details: Record<string, unknown>;
  status: string;
  created_at: string;
}
export interface WorkoutLog {
  id: string;
  member_id: string;
  session_id: string | null;
  session_name: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  feeling: number | null;
  notes: string | null;
  exercises: ExerciseLog[];
  warmup?: WarmupMove[];
  cardio?: CardioBlock | null;
  recommendations: Recommendation[];
  new_records: string[];
  source?: "app" | "free" | "import" | string;
  working_sets?: number;
  volume_kg?: number;
  duration_seconds?: number | null;
}
export interface WorkoutLogSummary {
  id: string;
  session_id?: string | null;
  session_name: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  feeling: number | null;
  working_sets: number;
  volume_kg: number;
}
export interface RecoveryCheckin {
  id: string;
  checkin_on: string;
  sleep_hours: number;
  sleep_quality: number;
  soreness: number;
  stress: number;
  energy: number;
  resting_hr: number | null;
  hrv_ms?: number | null;
  score: number;
  band: "good" | "moderate" | "low" | string;
  factors: string[];
  advice: string;
}
export interface CheckinInput {
  sleep_hours: number;
  sleep_quality: number;
  soreness: number;
  stress: number;
  energy: number;
  resting_hr?: number | null;
  hrv_ms?: number | null;
}
export interface AutoregulationAdjustment {
  readiness_score: number;
  readiness_band: string;
  readiness_factors: string[];
  adjustment_summary: string;
  coach_advice: string;
  session: {
    name: string;
    exercises: {
      exercise_name: string;
      original_sets: number;
      target_sets: number;
      rir_target: number;
      rir_offset: number;
    }[];
  } | null;
}

/* Explicabilidad determinista (motores de engines/, sin LLM) */
export interface RoutineExplanation {
  plan_id: string;
  routine_name: string;
  goal: string;
  engine_version: string;
  weekly_sets: Record<string, number>;
  key_points: string[];
  decisions: { code: string; message: string }[];
  warnings: unknown[];
}

export interface ExerciseAnalysis {
  exercise_id: string;
  exercise_name: string;
  sessions_analyzed: number;
  verdict: string;
  stalled: boolean;
  message: string;
  facts: string[];
  estimates: string[];
  reasons: string[];
  confidence: "low" | "medium" | "high" | string;
  suggestion: { from_kg?: number | null; to_kg?: number | null; target_reps?: number[] | null; set_delta?: number };
  engine_version: string;
}

export interface Branding {
  gym_id: string;
  is_active: boolean;
  brand_name: string | null;
  short_name: string | null;
  logo_url: string | null;
  logo_dark_url: string | null;
  logo_light_url: string | null;
  icon_url: string | null;
  welcome_image_url: string | null;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  background_color: string;
  surface_color: string;
  text_primary_color: string;
  text_secondary_color: string;
  button_primary_color: string;
  button_primary_text_color: string;
  welcome_title: string | null;
  welcome_subtitle: string | null;
  extra_settings?: Record<string, any>;
  created_at?: string;
  updated_at?: string;
}

export interface RecordRow {
  exercise_id: string;
  exercise_name: string;
  kind: "max_weight" | "est_1rm" | "max_reps" | string;
  value: number;
  reps: number;
  weight_kg: number;
  achieved_at: string;
}

export type { HealthCategory, DailySample } from "./lib/health/types";
import type { DailySample, HealthCategory } from "./lib/health/types";
export interface NutritionTarget { calories: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null }
export interface NutritionSummary {
  target: NutritionTarget | null;
  days: { day: string; calories: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null; fiber_g: number | null; water_ml: number | null }[];
  days_logged: number; avg_calories: number | null; avg_protein_g: number | null;
  calorie_adherence_pct: number | null; protein_adherence_pct: number | null; notes: string[]; disclaimer: string;
}
export interface Measurement {
  id: string;
  measured_on: string;
  weight_kg: number | null;
  waist_cm: number | null;
  hip_cm: number | null;
  neck_cm: number | null;
  body_fat_pct: number | null;
}

export interface BodySummary {
  latest: Measurement | null;
  height_cm: number | null;
  bmi: number | null;
  waist_hip_ratio: number | null;
  est_body_fat_pct: number | null;
  weight_change_30d: number | null;
  weight_trend_per_week: number | null;
  goal_feedback: string;
  disclaimer: string;
}

export interface ExerciseCatalogItem {
  id: string;
  name: string;
  primary_muscle: string;
  secondary_muscles: string[];
  equipment: string[];
  movement_pattern: string;
  slug?: string;
  reps_min?: number;
  reps_max?: number;
  /** Creado por ti y todavía privado. */
  is_custom?: boolean;
  /** Ilustración (RepDB): id y poses disponibles; `instructions` y `tips` en español. */
  repdb_id?: string | null;
  image_poses?: string[];
  instructions?: string[];
  tips?: string[];
}

export interface CustomExerciseInput {
  name: string;
  primary_muscle: string;
  exercise_type: "compound" | "isolation";
  equipment: string[];
  description: string | null;
}

export interface SwapOption {
  exercise_id: string;
  name: string;
  score: number;
  same_pattern: boolean;
  same_primary: boolean;
  free_weight: boolean;
  equipment: string[];
  reasons: string[];
}
export interface SwapOptions {
  exercise_log_id: string;
  current_exercise_id: string;
  current_exercise_name: string;
  equipment_incident: boolean;
  missing_equipment: string[];
  out_of_service: string[];
  options: SwapOption[];
  engine_version: string;
}

export type VolumeBand = "none" | "unplanned" | "low" | "below" | "on_target" | "above";
export interface MuscleVolume {
  muscle: string;
  label: string;
  effective_sets: number;
  planned_sets: number;
  ratio: number | null;
  band: VolumeBand;
}
export interface WeeklyVolume {
  member_id: string;
  week_start: string;
  week_end: string;
  plan_name: string | null;
  mesocycle_week: number | null;
  volume_factor: number;
  muscles: MuscleVolume[];
  total_effective_sets: number;
  total_planned_sets: number;
  engine_version: string;
}

export interface ImportResult {
  workouts_imported: number;
  workouts_already_imported: number;
  sets_imported: number;
  sets_rejected: number;
  personal_records_created: number;
  unmatched_exercises: { name: string; sets: number }[];
  errors: { line: number; reason: string }[];
}

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = "ApiError"; }
}

type FetchFn = typeof fetch;
export interface ClientOptions {
  baseUrl?: string;
  fetchImpl?: FetchFn;
  /** Se invoca ante un 401 en una petición autenticada (sesión caducada). */
  onUnauthorized?: () => void;
}

/** Extrae un mensaje legible del cuerpo de error del API ({detail: string | [{msg}]}). */
export function errorDetail(body: unknown, fallback: string): string {
  if (body && typeof body === "object" && "detail" in body) {
    const d = (body as { detail: unknown }).detail;
    if (typeof d === "string") return d;
    if (Array.isArray(d)) return d.map((x) => (x && typeof x === "object" && "msg" in x ? String((x as { msg: unknown }).msg) : "")).filter(Boolean).join("; ") || fallback;
  }
  return fallback;
}

export function createClient(opts: ClientOptions = {}) {
  const baseUrl = (opts.baseUrl ?? API_URL).replace(/\/+$/, "");
  const doFetch: FetchFn = opts.fetchImpl ?? ((...a) => fetch(...a));
  let token: string | null = null;
  let lastRefreshToken: string | null = null;

  async function raw(path: string, init: RequestInit = {}, auth = true): Promise<Response> {
    const headers = new Headers(init.headers);
    if (auth && token) headers.set("Authorization", `Bearer ${token}`);
    let res: Response;
    try {
      res = await doFetch(`${baseUrl}${path}`, { ...init, headers });
    } catch {
      throw new ApiError(0, "No se pudo conectar con el servidor. Revisa tu conexión.");
    }
    if (!res.ok) {
      let body: unknown = null;
      try { body = await res.json(); } catch { /* sin cuerpo JSON */ }
      if (res.status === 401 && auth && token) opts.onUnauthorized?.();
      throw new ApiError(res.status, errorDetail(body, res.statusText || `Error ${res.status}`));
    }
    return res;
  }

  async function request<T>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
    const res = await raw(path, init, auth);
    return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
  }

  const send = (method: string, body?: unknown): RequestInit => ({
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  return {
    setToken: (t: string | null) => { token = t; },
    getToken: () => token,
    getLastRefreshToken: () => lastRefreshToken,
    request,

    /** Devuelve el token (sin guardarlo). */
    async login(email: string, password: string): Promise<string> {
      const body = new URLSearchParams({ username: email, password }).toString();
      const r = await request<{ access_token: string; refresh_token?: string }>("/auth/login", { method: "POST", body, headers: { "Content-Type": "application/x-www-form-urlencoded" } }, false);
      if (r.refresh_token) {
        lastRefreshToken = r.refresh_token;
      }
      return r.access_token;
    },
    /** Alta pública. En la app siempre es una cuenta independiente (entrena ya, sin gimnasio). */
    register: (b: { email: string; password: string; first_name: string; last_name: string }) =>
      request<Me>("/auth/register", send("POST", { ...b, account_type: "independent", accept_terms: true, terms_version: LEGAL_VERSION }), false),   // la pantalla solo deja llamar tras marcar la casilla
    /** RGPD art. 20: copia de todos mis datos. */
    exportMyData: () => request<Record<string, unknown>>("/me/export"),
    /** RGPD art. 17: anonimiza mis datos y cierra la cuenta. */
    deleteMyAccount: () => request<{ status: string }>("/me/anonymize", send("POST")),
    /** Para quien ya tiene cuenta sin gimnasio: crea su espacio personal. */
    activatePersonalSpace: () => request<Me>("/me/personal/activate", send("POST", {})),
    async refreshSession(refreshToken: string): Promise<{ access_token: string; refresh_token: string } | null> {
      try {
        const r = await request<{ access_token: string; refresh_token: string }>("/auth/refresh", send("POST", { refresh_token: refreshToken }), false);
        token = r.access_token;
        lastRefreshToken = r.refresh_token;
        return r;
      } catch {
        return null;
      }
    },
    async logout(refreshToken?: string): Promise<void> {
      try {
        await request<void>("/auth/logout", send("POST", { refresh_token: refreshToken ?? lastRefreshToken ?? "" }), false);
      } catch {
        // Silencio en logout
      }
    },
    myBranding: () => request<Branding>("/me/branding"),
    currentBranding: (gymId?: string) => request<Branding>(gymId ? `/branding/current?gym_id=${gymId}` : "/branding/current", {}, false),
    me: () => request<Me>("/auth/me"),
    member: () => request<MemberInfo>("/me/member"),
    memberships: () => request<Membership[]>("/me/memberships"),
    plans: () => request<Plan[]>("/plans"),
    schedules: () => request<Schedule[]>("/schedules"),
    classes: () => request<GymClass[]>("/classes"),
    bookings: () => request<Booking[]>("/me/bookings"),
    book: (scheduleId: string) => request<Booking>(`/schedules/${scheduleId}/bookings`, send("POST", {})),
    cancelBooking: (id: string) => request<void>(`/bookings/${id}`, { method: "DELETE" }),
    qr: () => request<{ access_code: string }>("/me/qr"),

    /** null si el socio aún no tiene perfil (404). */
    async sportProfile(): Promise<SportProfile | null> {
      try { return await request<SportProfile>("/me/sport-profile"); } catch (e) { if (e instanceof ApiError && e.status === 404) return null; throw e; }
    },
    saveSportProfile: (p: SportProfileInput) => request<SportProfile>("/me/sport-profile", send("PUT", p)),
    workoutPlans: () => request<PlanSummary[]>("/me/workout-plans"),
    workoutPlan: (id: string) => request<WorkoutPlan>(`/workout-plans/${id}`),
    /** Edita una sesión de la rutina: ejercicios, series, repeticiones y día (0 = lunes … 6 = domingo; null = sin día fijo). */
    editPlanSession: (planId: string, sessionId: string, body: ReturnType<typeof buildEditBody>) =>
      request<WorkoutPlan>(`/workout-plans/${planId}/sessions/${sessionId}`, send("PUT", body)),
    reorderPlanSessions: (planId: string, sessionIds: string[]) =>
      request<WorkoutPlan>(`/workout-plans/${planId}/sessions/order`, send("PUT", { session_ids: sessionIds })),
    generatePlan: () => request<WorkoutPlan>("/me/workout-plans/generate", send("POST")),

    // Tracking & Ejecución de entrenamiento
    currentWorkout: () => request<WorkoutLog | null>("/me/workouts/current"),
    workoutHistory: (limit = 30) => request<WorkoutLogSummary[]>(`/me/workouts?limit=${limit}`),
    startWorkout: (sessionId?: string) => request<WorkoutLog>("/me/workouts/start", send("POST", { session_id: sessionId ?? null })),
    workoutLog: (id: string) => request<WorkoutLog>(`/me/workouts/${id}`),
    addSet: (logId: string, elId: string, set: { reps: number; weight_kg: number; rir?: number | null; is_warmup?: boolean }) =>
      request<LoggedSet>(`/me/workouts/${logId}/exercises/${elId}/sets`, send("POST", set)),
    /** Corrige una serie ya registrada (peso, repeticiones o RIR). */
    updateSet: (logId: string, setId: string, patch: { reps?: number; weight_kg?: number; rir?: number | null }) =>
      request<LoggedSet>(`/me/workouts/${logId}/sets/${setId}`, send("PATCH", patch)),
    deleteSet: (logId: string, setId: string) => request<void>(`/me/workouts/${logId}/sets/${setId}`, { method: "DELETE" }),
    substituteExercise: (logId: string, elId: string, exerciseId: string) =>
      request<WorkoutLog>(`/me/workouts/${logId}/exercises/${elId}/substitute`, send("POST", { exercise_id: exerciseId })),
    exerciseAlternatives: (exerciseId: string) => request<{ id: string; name: string }[]>(`/exercises/${exerciseId}/alternatives`),
    finishWorkout: (logId: string, body: { feeling?: number | null; notes?: string | null }) =>
      request<WorkoutLog>(`/me/workouts/${logId}/finish`, send("POST", body)),
    /** Entrenamiento libre (sin rutina ni mesociclo): guarda series y marcas igual que una sesión pautada. */
    startFreeWorkout: (name?: string, exerciseIds: string[] = []) =>
      request<WorkoutLog>("/me/workouts/start-free", send("POST", { name: name ?? null, exercise_ids: exerciseIds })),
    addExerciseToWorkout: (logId: string, exerciseId: string) =>
      request<WorkoutLog>(`/me/workouts/${logId}/exercises`, send("POST", { exercise_id: exerciseId })),
    removeExerciseFromWorkout: (logId: string, elId: string) =>
      request<WorkoutLog>(`/me/workouts/${logId}/exercises/${elId}`, { method: "DELETE" }),
    /** Smart Swap: alternativas con el material operativo del gimnasio. */
    swapOptions: (exerciseLogId: string) =>
      request<SwapOptions>("/me/workouts/current/swap-options", send("POST", { exercise_log_id: exerciseLogId })),
    weeklyVolume: (week?: string) => request<WeeklyVolume>(`/me/volume/weekly${week ? `?week=${week}` : ""}`),
    abandonWorkout: (logId: string) => request<WorkoutLog>(`/me/workouts/${logId}/abandon`, send("POST", {})),

    // Wellness & Recuperación
    async dailyCheckin(): Promise<RecoveryCheckin | null> {
      try {
        const list = await request<RecoveryCheckin[]>("/me/recovery?days=1");
        return list && list.length > 0 ? list[0] : null;
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
    saveDailyCheckin: (c: CheckinInput) => request<RecoveryCheckin>("/me/recovery", send("PUT", c)),
    async autoregulation(): Promise<AutoregulationAdjustment | null> {
      try { return await request<AutoregulationAdjustment>("/me/autoregulation"); } catch (e) { if (e instanceof ApiError && (e.status === 404 || e.status === 409)) return null; throw e; }
    },
    records: () => request<RecordRow[]>("/me/records"),
    recommendations: (status = "pending") =>
      request<Recommendation[]>(`/me/recommendations${status ? `?status=${status}` : ""}`),
    async bodySummary(): Promise<BodySummary | null> {
      try { return await request<BodySummary>("/me/body-summary"); } catch (e) { if (e instanceof ApiError && (e.status === 404 || e.status === 409)) return null; throw e; }
    },
    measurements: (limit = 10) => request<Measurement[]>(`/me/measurements?limit=${limit}`),
    saveMeasurement: (data: Partial<Measurement>) => request<Measurement>("/me/measurements", send("PUT", data)),
    // Sincronización con Apple Salud / Health Connect y nutrición
    healthConsents: () => request<{ category: HealthCategory; granted: boolean }[]>("/me/health/consents"),
    grantHealthConsent: (category: HealthCategory) => request<{ category: HealthCategory; granted: boolean }>(`/me/health/consents/${category}`, send("PUT", {})),
    revokeHealthConsent: (category: HealthCategory) => request<void>(`/me/health/consents/${category}`, { method: "DELETE" }),
    ingestHealth: (samples: DailySample[]) =>
      request<{ saved: number; skipped_no_consent: number; skipped_out_of_range: number; applied_to_measurements: number }>("/me/health/samples", send("POST", { samples })),
    async nutrition(days = 14): Promise<NutritionSummary | null> {
      try { return await request<NutritionSummary>(`/me/nutrition?days=${days}`); } catch (e) { if (e instanceof ApiError && (e.status === 404 || e.status === 409)) return null; throw e; }
    },
    saveNutritionTarget: (t: NutritionTarget) => request<NutritionTarget>("/me/nutrition/target", send("PUT", t)),
    /** Crea un ejercicio propio (privado); TranIA lo revisa para ampliar el catálogo general. */
    createExercise: (body: CustomExerciseInput) => request<ExerciseCatalogItem>("/me/exercises", send("POST", body)),
    exercisesCatalog: (muscle?: string, equipment?: string, limit?: number) => {
      const q = new URLSearchParams();
      if (muscle) q.set("muscle", muscle);
      if (equipment) q.set("equipment", equipment);
      if (limit) q.set("limit", String(limit));
      const qs = q.toString();
      return request<ExerciseCatalogItem[]>(`/exercises${qs ? `?${qs}` : ""}`);
    },

    checkout: (planId: string, recurring = false) => request<Checkout>("/me/checkout", send("POST", { plan_id: planId, recurring })),
    getCheckout: (id: string) => request<Checkout>(`/me/checkout/${id}`),
    simulateCheckout: (id: string, approve: boolean) => request<Checkout>(`/me/checkout/${id}/simulate?approve=${approve}`, send("POST")),

    /** Foto del socio como data URI (la ruta exige Authorization). null si no hay foto (404/405). */
    async photo(): Promise<string | null> {
      let res: Response;
      try { res = await raw("/me/photo"); } catch (e) {
        if (e instanceof ApiError && (e.status === 404 || e.status === 405)) return null;
        throw e;
      }
      const blob = await res.blob();
      return new Promise<string>((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result));
        fr.onerror = () => reject(new ApiError(0, "No se pudo leer la foto."));
        fr.readAsDataURL(blob);
      });
    },
    async uploadPhoto(file: PhotoFile): Promise<void> {
      const form = new FormData();
      // En React Native, FormData acepta {uri, name, type} como parte de archivo.
      form.append("file", file as unknown as Blob);
      await request<unknown>("/me/photo", { method: "PUT", body: form });
    },

    /* --- Explicabilidad determinista (decisiones razonadas de los motores) --- */
    explainRoutine: () => request<RoutineExplanation>("/me/explain/routine"),
    explainExercise: (exercise_id: string) => request<ExerciseAnalysis>(`/me/explain/exercises/${exercise_id}`),
  };
}

export type ApiClient = ReturnType<typeof createClient>;
