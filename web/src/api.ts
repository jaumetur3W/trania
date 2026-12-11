export const API_URL: string = import.meta.env.VITE_API_URL ?? "http://localhost:8000";
const TOKEN_KEY = "trania.token";
const REFRESH_TOKEN_KEY = "trania.refresh_token";
const GYM_KEY = "trania.gym";

export type Role = "SUPERADMIN" | "ADMIN" | "TRAINER" | "MEMBER";
export interface Me {
  id: string; gym_id: string | null; email: string; first_name: string; last_name: string;
  role: Role; permissions: string[]; has_photo?: boolean; gym_name?: string | null;
  gym_plan_tier?: "free" | "solo" | "pro" | "elite" | "personal" | null;
  gym_plan_features?: string[];
  /** personal = entrena por su cuenta sin gimnasio · gym = socio/empleado de un gimnasio · null = aún sin espacio */
  account_type?: "personal" | "gym" | null;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const localStore = (key: string) => ({
  get: () => {
    try {
      return localStorage.getItem(key) || sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set: (v: string) => {
    try {
      localStorage.setItem(key, v);
      sessionStorage.setItem(key, v);
    } catch { /* sin storage */ }
  },
  clear: () => {
    try {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    } catch { /* sin storage */ }
  },
});

export const tokenStore = localStore(TOKEN_KEY);
export const refreshTokenStore = localStore(REFRESH_TOKEN_KEY);
/** Gimnasio de trabajo del SUPERADMIN (se envía como ?gym_id=; el backend lo ignora para el resto). */
export const gymStore = localStore(GYM_KEY);

let isRefreshing = false;
let refreshSubscribers: ((token: string | null) => void)[] = [];

function onRefreshed(token: string | null) {
  refreshSubscribers.forEach((cb) => cb(token));
  refreshSubscribers = [];
}

async function rawRequest(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const token = tokenStore.get();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let url = `${API_URL}${path}`;
  const gym = gymStore.get();
  if (gym && !path.startsWith("/auth") && !path.startsWith("/gyms") && !path.includes("gym_id=")) {
    url += (path.includes("?") ? "&" : "?") + `gym_id=${encodeURIComponent(gym)}`;
  }
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers });
  } catch (err) {
    if (err instanceof TypeError || (err instanceof Error && err.name === "TypeError")) {
      throw new ApiError(
        0,
        `No se pudo conectar con el servidor backend (${API_URL}). Comprueba que el servidor está en ejecución, que el puerto es correcto y que las políticas CORS lo permiten.`
      );
    }
    throw err;
  }

  // Renovación automática de sesión ante token expirado (401)
  if (res.status === 401 && !path.startsWith("/auth/login") && !path.startsWith("/auth/refresh")) {
    const refreshToken = refreshTokenStore.get();
    if (refreshToken) {
      if (!isRefreshing) {
        isRefreshing = true;
        try {
          const ok = await api.refreshSession();
          isRefreshing = false;
          if (ok) {
            onRefreshed(tokenStore.get());
            headers.set("Authorization", `Bearer ${tokenStore.get()}`);
            return fetch(url, { ...init, headers });
          } else {
            onRefreshed(null);
          }
        } catch {
          isRefreshing = false;
          onRefreshed(null);
        }
      } else {
        return new Promise<Response>((resolve, reject) => {
          refreshSubscribers.push((newToken) => {
            if (newToken) {
              headers.set("Authorization", `Bearer ${newToken}`);
              resolve(fetch(url, { ...init, headers }));
            } else {
              reject(new ApiError(401, "Sesión caducada"));
            }
          });
        });
      }
    }
  }

  if (!res.ok) {
    let detail = res.statusText;
    try {
      const b = await res.json();
      if (typeof b.detail === "string") detail = b.detail;
      else if (Array.isArray(b.detail)) detail = b.detail.map((d: { msg: string }) => d.msg).join("; ");
    } catch { /* sin cuerpo */ }
    throw new ApiError(res.status, detail);
  }
  return res;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await rawRequest(path, init);
  return res.status === 204 ? (undefined as T) : res.json();
}

const json = (method: string, body?: unknown): RequestInit => ({
  method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
});

export const http = {
  get: <T,>(path: string) => request<T>(path),
  post: <T,>(path: string, body?: unknown) => request<T>(path, json("POST", body)),
  patch: <T,>(path: string, body: unknown) => request<T>(path, json("PATCH", body)),
  put: <T,>(path: string, body: unknown) => request<T>(path, json("PUT", body)),
  del: <T = void,>(path: string) => request<T>(path, { method: "DELETE" }),
  /** Descarga un recurso protegido (p. ej. una foto) como Blob, enviando el token. */
  blob: async (path: string) => (await rawRequest(path)).blob(),
  /** Sube un archivo (multipart, campo `file`). */
  upload: (path: string, file: File) => { const fd = new FormData(); fd.append("file", file); return request<void>(path, { method: "PUT", body: fd }); },
};

export const api = {
  async login(email: string, password: string): Promise<void> {
    const body = new URLSearchParams({ username: email, password });
    const r = await request<{ access_token: string; refresh_token?: string }>("/auth/login", { method: "POST", body });
    tokenStore.set(r.access_token);
    if (r.refresh_token) refreshTokenStore.set(r.refresh_token);
  },
  async refreshSession(): Promise<boolean> {
    const refreshToken = refreshTokenStore.get();
    if (!refreshToken) return false;
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!res.ok) {
        tokenStore.clear();
        refreshTokenStore.clear();
        return false;
      }
      const data = await res.json();
      tokenStore.set(data.access_token);
      if (data.refresh_token) refreshTokenStore.set(data.refresh_token);
      return true;
    } catch {
      return false;
    }
  },
  async logout(): Promise<void> {
    const refresh = refreshTokenStore.get();
    try {
      if (refresh) await http.post("/auth/logout", { refresh_token: refresh });
      else await http.post("/auth/logout");
    } catch { /* continua limpieza local */ }
    tokenStore.clear();
    refreshTokenStore.clear();
    gymStore.clear();
  },
  me: () => request<Me>("/auth/me"),
  health: () => request<{ status: string; version: string }>("/health"),
  branding: {
    get: (gymId?: string) =>
      http.get<Branding>(gymId ? `/me/branding?gym_id=${encodeURIComponent(gymId)}` : "/me/branding"),
    getCurrent: (gymId?: string, slug?: string) => {
      const params = new URLSearchParams();
      if (gymId) params.set("gym_id", gymId);
      if (slug) params.set("slug", slug);
      const q = params.toString();
      return http.get<Branding>(`/branding/current${q ? `?${q}` : ""}`);
    },
    getAdmin: (gymId: string) => http.get<Branding>(`/gyms/${gymId}/branding`),
    update: (gymId: string, body: Partial<Branding>) => http.put<Branding>(`/gyms/${gymId}/branding`, body),
    uploadAsset: async (gymId: string, assetType: string, file: File) => {
      const fd = new FormData();
      fd.append("asset_type", assetType);
      fd.append("file", file);
      const res = await rawRequest(`/gyms/${gymId}/branding/asset`, { method: "POST", body: fd });
      if (!res.ok) {
        let err = "Error al subir el archivo";
        try {
          const b = await res.json();
          if (b.detail) err = b.detail;
        } catch { /* cuerpo vacio */ }
        throw new ApiError(res.status, err);
      }
      return res.json() as Promise<Branding>;
    },
    reset: (gymId: string) => http.post<Branding>(`/gyms/${gymId}/branding/reset`),
    toggleStatus: (gymId: string, isActive: boolean) =>
      http.patch<Branding>(`/gyms/${gymId}/branding/status`, { is_active: isActive }),
    checkContrast: (textColor: string, bgColor: string) =>
      http.post<ContrastCheckResult>("/branding/contrast-check", { text_color: textColor, bg_color: bgColor }),
  },
  explain: {
    routine: () => http.get<RoutineExplanation>("/me/explain/routine"),
    exercise: (exercise_id: string) => http.get<ExerciseAnalysis>(`/me/explain/exercises/${exercise_id}`),
  },
};

export interface ContrastMetric {
  ratio: number;
  wcag_aa: boolean;
  wcag_aa_large: boolean;
  wcag_aaa: boolean;
  level: string;
  warning: string | null;
}

export interface ContrastReport {
  text_on_background: ContrastMetric;
  text_secondary_on_background: ContrastMetric;
  text_on_surface: ContrastMetric;
  button_text_on_button: ContrastMetric;
  overall_accessible: boolean;
  warnings: string[];
}

export interface ContrastCheckResult {
  text_color: string;
  bg_color: string;
  ratio: number;
  wcag_aa: boolean;
  wcag_aa_large: boolean;
  wcag_aaa: boolean;
  level: string;
  warning: string | null;
}

export interface BrandingExtraSettings {
  border_radius?: "sharp" | "rounded" | "pill";
  logo_size?: "sm" | "md" | "lg";
  font_family?: "archivo" | "space_grotesk" | "inter" | "system";   // space_grotesk: valor antiguo, equivale a archivo
  button_style?: "solid" | "rounded" | "pill";
  preset_name?: string;
  [key: string]: unknown;
}

export interface Branding {
  id?: string;
  gym_id?: string;
  name: string;
  short_name?: string | null;
  logo_url?: string | null;
  logo_dark_url?: string | null;
  logo_light_url?: string | null;
  icon_url?: string | null;
  welcome_image_url?: string | null;
  welcome_title?: string | null;
  welcome_subtitle?: string | null;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  background_color: string;
  surface_color: string;
  surface_raised_color: string;
  border_color: string;
  text_primary_color: string;
  text_secondary_color: string;
  button_primary_color: string;
  button_primary_text_color: string;
  is_active: boolean;
  is_custom: boolean;
  contrast_report?: ContrastReport | null;
  extra_settings?: BrandingExtraSettings;
}

/* ---------- Tipos de dominio usados por la UI ---------- */
export interface Gym {
  online_payments_enabled?: boolean;
  id: string;
  name: string;
  slug: string;
  admin_email?: string;
  is_active: boolean;
  city: string | null;
  plan_tier?: "free" | "solo" | "pro" | "elite" | string;
  plan_status?: "active" | "trial" | "past_due" | "cancelled" | string;
  plan_started_at?: string | null;
  plan_expires_at?: string | null;
  plan_price_cents?: number;
  plan_cancel_at_period_end?: boolean;
  plan_pending_downgrade?: string | null;
}
export interface GymSaaSInvoice {
  id: string;
  gym_id: string;
  number: string;
  plan_tier: string;
  amount_cents: number;
  currency: string;
  status: string;
  payment_method: string;
  reference: string | null;
  period_start: string;
  period_end: string;
  paid_at: string | null;
  created_at: string;
}
export interface GymPlanHistory {
  id: string;
  gym_id: string;
  from_tier: string;
  to_tier: string;
  changed_by_user_id: string | null;
  reason: string;
  notes: string | null;
  created_at: string;
}
export interface CommercialPlanInfo {
  tier: "free" | "solo" | "pro" | "elite";
  name: string;
  price_cents: number;
  currency: string;
  billing_period: string;
  max_members: number | null;
  max_trainers: number | null;
  features: string[];
  description: string;
}
export interface GymSubscriptionDetail {
  gym_id: string;
  gym_name: string;
  plan_tier: "free" | "solo" | "pro" | "elite";
  plan_name: string;
  plan_status: "active" | "trial" | "past_due" | "cancelled";
  price_cents: number;
  currency: string;
  billing_period: string;
  plan_started_at: string | null;
  plan_expires_at: string | null;
  plan_cancel_at_period_end: boolean;
  plan_pending_downgrade: string | null;
  active_members: number;
  max_members: number | null;
  members_quota_reached: boolean;
  active_trainers: number;
  max_trainers: number | null;
  trainers_quota_reached: boolean;
  features: string[];
  description: string;
  invoices: GymSaaSInvoice[];
  history: GymPlanHistory[];
  available_plans: Record<string, CommercialPlanInfo>;
}
export interface SaaSCheckoutResult {
  id: string;
  checkout_url: string;
  target_tier: string;
  amount_cents: number;
  currency: string;
  simulated: boolean;
  status: string;
}
export interface PlanUsage {
  gym_id: string;
  gym_name: string;
  plan_tier: "free" | "solo" | "pro" | "elite";
  plan_name: string;
  active_members: number;
  max_members: number | null;
  members_quota_reached: boolean;
  active_trainers: number;
  max_trainers: number | null;
  trainers_quota_reached: boolean;
  features: string[];
}
export interface Summary {
  members_total: number; members_active: number; new_members_30d: number; left_members_30d: number;
  active_memberships: number; expiring_memberships_7d: number; revenue_month_cents: number;
  pending_payments_cents: number; occupancy_now: number; upcoming_sessions_7d: number;
  bookings_upcoming: number; equipment_out_of_order: number;
  recent_activity: { action: string; entity_type: string; created_at: string }[];
}
export interface MonthPoint { month: string; revenue_cents: number; new_members: number }
export interface DayPoint { day: string; value: number }
/** Métricas de toda la plataforma (solo SUPERADMIN, solo agregados). */
export interface PlatformSummary {
  generated_at: string; days: number;
  visits: { today: number; last_7d: number; last_30d: number; total: number; series: DayPoint[] };
  users: { total: number; new_7d: number; new_30d: number; active_7d: number; personal: number; gym_members: number; staff: number; series: DayPoint[] };
  gyms: { total: number; new_30d: number; by_plan: Record<string, number> };
  training: { workouts_total: number; workouts_7d: number; workouts_30d: number; athletes_7d: number; sets_30d: number; routines_active: number; routines_30d: number; series: DayPoint[] };
}
export interface Member {
  access_code?: string;
  id: string;
  user_id?: string | null;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  status: string;
  joined_at: string;
  trainer_id: string | null;
  notes: string | null;
  has_photo?: boolean;
  temporary_password?: string | null;
  invitation_url?: string | null;
  membership_id?: string | null;
}
export type PlanCategory = "access" | "classes" | "addon";
export interface Plan { id: string; name: string; description: string | null; price_cents: number; currency: string; duration_days: number; is_active: boolean; category: PlanCategory }
export interface Membership { category: PlanCategory; id: string; member_id: string; plan_id: string; start_date: string; end_date: string; status: string; cancel_at_period_end: boolean; price_cents: number; currency: string }
export interface Payment { membership_id?: string | null; id: string; member_id: string; amount_cents: number; refunded_cents: number; currency: string; method: string; status: string; concept: string | null; created_at: string }
export interface GymClass { id: string; name: string; duration_minutes: number; default_capacity: number | null; default_trainer_id: string | null }
export interface ShiftSchedule {
  day: number;
  name?: string;
  enabled: boolean;
  start_time: string;
  end_time: string;
}

export interface FinePermissions {
  can_manage_classes: boolean;
  can_manage_members: boolean;
  can_view_reports: boolean;
}

export interface Employee {
  id: string;
  first_name: string;
  last_name: string;
  email: string | null;
  job_title: string | null;
  is_trainer: boolean;
  specialties: string[];
  is_active: boolean;
  user_id: string | null;
  work_schedule?: ShiftSchedule[] | null;
  fine_permissions?: FinePermissions | null;
  temporary_password?: string | null;
  invitation_url?: string | null;
}
export interface Checkout { id: string; status: string; provider: string; checkout_url: string | null; plan_id: string; amount_cents: number; currency: string; simulated: boolean; recurring?: boolean }
export interface Room { id: string; name: string; capacity: number }
export interface Schedule { id: string; class_id: string; room_id: string | null; trainer_id: string | null; starts_at: string; ends_at: string; capacity: number; status: string; booked_count: number; waitlist_count: number }
export interface Booking { id: string; schedule_id: string; member_id: string; status: string; created_at: string }
export interface Equipment {
  id: string; name: string; category: string; status: string; room_id: string | null;
  brand?: string | null; info_url?: string | null; serial_number?: string | null; notes?: string | null;
}
/** Propuesta de ficha al escanear el QR de una máquina: se revisa y corrige antes de guardar. */
export interface EquipmentScan {
  source: string; info_url: string | null; fetched: boolean; name: string; brand: string | null; category: string;
  serial_number: string | null; notes: string | null; confidence: Record<string, "high" | "medium" | "low">;
  warnings: string[]; already_registered: boolean;
}
export interface AccessLog { id: string; member_id: string | null; direction: string; result: string; reason: string | null; created_at: string }

export interface Exercise {
  id: string; gym_id: string | null; slug: string; name: string; description: string | null; primary_muscle: string;
  secondary_muscles: string[]; movement_pattern: string; exercise_type: "compound" | "isolation"; equipment: string[];
  difficulty: number; joint_stress: string[]; technique: string | null; common_mistakes: string[];
  sets_min: number; sets_max: number; reps_min: number; reps_max: number; rest_seconds: number; rir_recommended: number;
  /** Creado por ti y todavía privado. */
  is_custom?: boolean; review_status?: "pending" | "approved" | "rejected" | null;
  /** Ilustración (RepDB): id y poses disponibles (start/peak o main); `instructions` y `tips` en español. */
  repdb_id?: string | null; image_poses?: string[]; instructions?: string[]; tips?: string[];
}
export interface ExerciseProposal {
  id: string; name: string; description: string | null; primary_muscle: string; equipment: string[];
  exercise_type: "compound" | "isolation"; created_at: string; same_name_count: number;
}
export interface SportProfile {
  member_id: string; goal: string; experience_level: string; days_per_week: number; session_minutes: number;
  equipment: string[]; limitations: string[]; limitations_note: string | null; height_cm: number | null;
  weight_kg: number | null; sports_history: string | null; health_data_consent_at: string;
}
export interface PlanExercise { id: string; exercise_id: string; exercise_name: string; primary_muscle: string; position: number; role: string; sets: number; reps_min: number; reps_max: number; rest_seconds: number; rir_target: number; justification: string | null }
export interface PlanSession { id: string; day_index: number; weekday?: number | null; name: string; focus: string[]; est_minutes: number; status: string; exercises: PlanExercise[]; warmup?: WarmupMove[]; cardio?: CardioBlock | null }
export interface WarmupMove { name: string; detail: string }
export interface CardioBlock { minutes: number; intensity: "suave" | "moderada"; how: string; options: string[] }
export interface WorkoutPlan {
  id: string; member_id: string; name: string; goal: string; status: string; generator_version: string; created_at: string;
  rationale: { code: string; message: string }[]; warnings: string[]; weekly_sets: Record<string, number>; sessions: PlanSession[];
}
export interface PlanSummary { id: string; name: string; goal: string; status: string; created_at: string }

export interface UserAccount {
  id: string;
  gym_id: string | null;
  gym_name?: string | null;
  email: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  role: Role;
  permissions?: string[];
  is_active: boolean;
  has_photo?: boolean;
  created_at?: string;
  gym_plan_tier?: string | null;
  gym_plan_features?: string[];
  member_id?: string | null;
  employee_id?: string | null;
  is_member?: boolean;
  is_employee?: boolean;
  employee_job_title?: string | null;
  account_status?: "active" | "invited" | "blocked" | "unaffiliated";
  invitation_pending?: boolean;
  invitation_token?: string | null;
}

export interface UserLookupOut {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  phone?: string | null;
  role: string;
  gym_id?: string | null;
  gym_name?: string | null;
  can_link: boolean;
  link_status: string;
}

export interface InvitationValidateOut {
  valid: boolean;
  email: string;
  first_name: string;
  last_name: string;
  gym_name?: string | null;
}

export interface InvitationAcceptIn {
  token: string;
  password: string;
}

export interface InvitationResendOut {
  invitation_token: string;
  invitation_url: string;
  sent_at: string;
}

export interface LoggedSet { id: string; set_number: number; reps: number; weight_kg: number; rir: number | null; rpe: number | null; is_warmup: boolean; new_records: string[];
  /** Has llegado al objetivo de repeticiones: prueba más peso en la siguiente serie (solo una sugerencia). */
  next_load_hint?: { from_kg: number; to_kg: number; reps_min: number; reps_max: number; message: string } | null }
export interface ExerciseLog {
  id: string; exercise_id: string; exercise_name: string; primary_muscle: string; position: number; target_sets: number;
  reps_min: number; reps_max: number; rest_seconds: number; rir_target: number; sets: LoggedSet[];
  last_session: { on: string; sets: { reps: number; weight_kg: number; rir: number | null }[] } | null;
  best: Record<string, number>; suggested_weight_kg: number | null; suggestion_note: string | null; substituted_for_exercise_id: string | null;
  /** Del plan (null en entrenos libres): papel en la sesión y por qué lo eligió el generador. */
  role?: string | null; justification?: string | null;
}
export interface Recommendation {
  id: string; member_id: string; exercise_id: string | null; exercise_name: string | null; kind: string; message: string;
  reasons: string[]; confidence: "low" | "medium" | "high"; details: Record<string, unknown>; status: string; created_at: string;
}
export interface WorkoutLogData {
  id: string; session_name: string; status: "in_progress" | "completed" | "abandoned"; started_at: string; finished_at: string | null;
  feeling: number | null; exercises: ExerciseLog[]; recommendations: Recommendation[]; new_records: string[];
  warmup?: WarmupMove[]; cardio?: CardioBlock | null;
}
export interface WorkoutSummary { id: string; session_id?: string | null; session_name: string; status: string; started_at: string; finished_at: string | null; feeling: number | null; working_sets: number; volume_kg: number }
export interface RecordRow { exercise_id: string; exercise_name: string; kind: string; value: number; reps: number; weight_kg: number; achieved_at: string }
export interface ProgressPointData { on: string; top_weight_kg: number; est_1rm: number | null; volume_kg: number; working_sets: number }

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

export interface RecoveryCheckin {
  id: string;
  checkin_on: string;
  score: number;
  band: "good" | "moderate" | "low";
  factors: string[];
  advice: string;
}

export interface Invoice {
  id: string;
  payment_id: string;
  number: string;
  issued_at: string;
  total_cents: number;
  tax_rate_bp: number;
  customer_name: string;
  customer_tax_id: string | null;
}

export interface InvoiceDetail {
  id: string;
  gym_id: string;
  gym_name: string;
  gym_legal_name: string | null;
  gym_tax_id: string | null;
  gym_address: string | null;
  gym_city: string | null;
  gym_country: string | null;
  gym_email: string | null;
  gym_phone: string | null;
  payment_id: string;
  number: string;
  issued_at: string;
  customer_name: string;
  customer_tax_id: string | null;
  customer_email: string | null;
  concept: string;
  currency: string;
  subtotal_cents: number;
  tax_rate_bp: number;
  tax_cents: number;
  total_cents: number;
  payment_method: string;
  paid_at: string | null;
}

export interface AutoregulatedSession {
  version: string;
  original_name: string;
  session: PlanSession;
  readiness_band: "optimal" | "moderate" | "low" | "critical";
  strategy: "full_capacity" | "standard" | "reduced_volume" | "active_recovery";
  modifications: string[];
  coach_advice: string;
}

export interface MesocycleExercise {
  exercise_id: string;
  sets: number;
  reps_min: number;
  reps_max: number;
  rest_seconds: number;
  rir: number;
  role: string;
  justification: string;
}

export interface MesocycleSession {
  name: string;
  focus: string[];
  exercises: MesocycleExercise[];
  est_minutes: number;
}

export interface MesocycleWeek {
  week_number: number;
  phase_name: "intro" | "accumulation" | "intensification" | "deload";
  phase_title: string;
  volume_factor: number;
  rir_target_offset: number;
  sessions: MesocycleSession[];
  objectives: string[];
}

export interface MesocyclePlan {
  version: string;
  total_weeks: number;
  goal: string;
  weeks: MesocycleWeek[];
  principles: string[];
}

export async function openInvoicePrint(invoiceId: string): Promise<void> {
  const token = tokenStore.get();
  const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
  const res = await fetch(`${API_URL}/invoices/${invoiceId}/render`, { headers });
  if (!res.ok) throw new Error("No se pudo cargar la factura");
  const html = await res.text();
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank");
}

/* ---------- Explicabilidad determinista (motores de engines/, sin LLM) ---------- */
export interface EngineDecision {
  code: string;
  message: string;
}

export interface RoutineExplanation {
  plan_id: string;
  routine_name: string;
  goal: string;
  engine_version: string;
  weekly_sets: Record<string, number>;
  key_points: string[];
  decisions: EngineDecision[];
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
  confidence: "low" | "medium" | "high";
  suggestion: { from_kg?: number | null; to_kg?: number | null; target_reps?: number[] | null; set_delta?: number };
  engine_version: string;
}

/* ---------- Volumen efectivo semanal (mapa de calor) ---------- */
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
