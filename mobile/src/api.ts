import { API_URL } from "./config";

export type Role = "SUPERADMIN" | "ADMIN" | "TRAINER" | "MEMBER";
export interface Me { id: string; email: string; first_name: string; last_name: string; role: Role; permissions: string[]; has_photo?: boolean }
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
export interface PlanSession { day_index: number; name: string; est_minutes: number; exercises: PlanExercise[] }
export interface WorkoutPlan {
  id: string; name: string; goal: string; status: string; generator_version?: string; created_at: string;
  rationale: { code?: string; message: string }[]; warnings: string[]; weekly_sets: Record<string, number>; sessions: PlanSession[];
}
export interface PlanSummary { id: string; name: string; goal: string; status: string; created_at: string }
export interface PhotoFile { uri: string; name: string; type: string }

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
    request,

    /** Devuelve el token (sin guardarlo). */
    async login(email: string, password: string): Promise<string> {
      const body = new URLSearchParams({ username: email, password }).toString();
      const r = await request<{ access_token: string }>("/auth/login", { method: "POST", body, headers: { "Content-Type": "application/x-www-form-urlencoded" } }, false);
      return r.access_token;
    },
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
  };
}

export type ApiClient = ReturnType<typeof createClient>;
