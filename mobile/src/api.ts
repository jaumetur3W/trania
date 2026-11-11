import { API_URL } from "./config";

export type Role = "SUPERADMIN" | "ADMIN" | "TRAINER" | "MEMBER";
export interface Me {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: Role;
  permissions: string[];
  has_photo?: boolean;
  gym_plan_tier?: "free" | "pro" | "elite" | null;
  gym_plan_features?: string[];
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
export interface PlanExercise { exercise_name: string; role: string; sets: number; reps_min: number; reps_max: number; rest_seconds: number; rir_target: number }
export interface PlanSession { id?: string; day_index: number; name: string; est_minutes: number; exercises: PlanExercise[] }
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
  recommendations: Recommendation[];
  new_records: string[];
}
export interface WorkoutLogSummary {
  id: string;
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

export interface AIProposal {
  kind: string;
  exercise_id: string | null;
  exercise_name: string | null;
  adjustment: string;
  rationale: string;
  details: Record<string, unknown>;
  validation_status: "pending" | "validated" | "rejected";
  validation_notes: string | null;
}

export interface AIMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  proposal: AIProposal | null;
  created_at: string;
}

export interface AIConversationItem {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count: number;
}

export interface AIConversationDetail {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  messages: AIMessage[];
}

export interface AIChatOut {
  conversation_id: string;
  message_id: string;
  reply: string;
  proposal: AIProposal | null;
  disclaimer: string | null;
  model: string;
  tokens_used: number;
  latency_ms: number;
}

export interface AIExplainRoutineOut {
  explanation: string;
  routine_name: string;
  goal: string;
  key_points: string[];
  model: string;
  tokens_used: number;
}

export interface AIPlateauAnalysisOut {
  exercise_name: string;
  analysis: string;
  facts: string[];
  estimates: string[];
  hypotheses: string[];
  proposal: AIProposal | null;
  model: string;
  tokens_used: number;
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
}

export interface AIStatusOut {
  enabled: boolean;
  provider: string;
  model: string;
  base_url: string;
  is_healthy: boolean;
  quota_used_today: number;
  quota_limit_daily: number;
  plan_tier?: string;
  plan_name?: string;
  feature_allowed?: boolean;
  gym_quota_used_today?: number;
  gym_quota_limit_daily?: number;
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
    generatePlan: () => request<WorkoutPlan>("/me/workout-plans/generate", send("POST")),

    // Tracking & Ejecución de entrenamiento
    currentWorkout: () => request<WorkoutLog | null>("/me/workouts/current"),
    workoutHistory: (limit = 30) => request<WorkoutLogSummary[]>(`/me/workouts?limit=${limit}`),
    startWorkout: (sessionId?: string) => request<WorkoutLog>("/me/workouts/start", send("POST", { session_id: sessionId ?? null })),
    workoutLog: (id: string) => request<WorkoutLog>(`/me/workouts/${id}`),
    addSet: (logId: string, elId: string, set: { reps: number; weight_kg: number; rir?: number | null; is_warmup?: boolean }) =>
      request<LoggedSet>(`/me/workouts/${logId}/exercises/${elId}/sets`, send("POST", set)),
    deleteSet: (logId: string, setId: string) => request<void>(`/me/workouts/${logId}/sets/${setId}`, { method: "DELETE" }),
    substituteExercise: (logId: string, elId: string, exerciseId: string) =>
      request<WorkoutLog>(`/me/workouts/${logId}/exercises/${elId}/substitute`, send("POST", { exercise_id: exerciseId })),
    exerciseAlternatives: (exerciseId: string) => request<{ id: string; name: string }[]>(`/exercises/${exerciseId}/alternatives`),
    finishWorkout: (logId: string, body: { feeling?: number | null; notes?: string | null }) =>
      request<WorkoutLog>(`/me/workouts/${logId}/finish`, send("POST", body)),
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
    exercisesCatalog: (muscle?: string, equipment?: string) => {
      const q = new URLSearchParams();
      if (muscle) q.set("muscle", muscle);
      if (equipment) q.set("equipment", equipment);
      const qs = q.toString();
      return request<ExerciseCatalogItem[]>(`/exercises${qs ? `?${qs}` : ""}`);
    },

    checkout: (planId: string) => request<Checkout>("/me/checkout", send("POST", { plan_id: planId })),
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

    /* --- TranIA Coach (IA Propia) --- */
    getAIStatus: () => request<AIStatusOut>("/me/ai/status"),
    listAIConversations: () => request<AIConversationItem[]>("/me/ai/conversations"),
    getAIConversation: (id: string) => request<AIConversationDetail>(`/me/ai/conversations/${id}`),
    deleteAIConversation: (id: string) => request<void>(`/me/ai/conversations/${id}`, { method: "DELETE" }),
    postAIChat: (message: string, conversation_id?: string) =>
      request<AIChatOut>("/me/ai/chat", send("POST", { message, conversation_id })),
    explainRoutine: (session_id?: string) =>
      request<AIExplainRoutineOut>("/me/ai/explain-routine", send("POST", { session_id })),
    analyzePlateau: (exercise_id: string) =>
      request<AIPlateauAnalysisOut>("/me/ai/analyze-plateau", send("POST", { exercise_id })),
  };
}

export type ApiClient = ReturnType<typeof createClient>;
