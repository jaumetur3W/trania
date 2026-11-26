import * as SecureStore from "expo-secure-store";
import { addDays, dayKey } from "./aggregate";
import { CATEGORIES, type DailySample, type HealthCategory, type HealthProvider } from "./types";

const LAST_SYNC_KEY = "trania.health.lastSync";
const FIRST_SYNC_DAYS = 30;
const OVERLAP_DAYS = 1; // las lecturas de ayer pueden completarse tarde (pasos, sueño)
export const BATCH = 500; // máximo del backend por petición

export interface HealthApi {
  healthConsents(): Promise<{ category: HealthCategory; granted: boolean }[]>;
  ingestHealth(samples: DailySample[]): Promise<{ saved: number; skipped_no_consent: number; skipped_out_of_range: number; applied_to_measurements: number }>;
}

export interface SyncResult {
  status: "ok" | "unavailable" | "no_consent" | "denied" | "error";
  read: number;
  saved: number;
  skipped: number;
  categories: HealthCategory[];
  message?: string;
}

const store = {
  get: async () => { try { return await SecureStore.getItemAsync(LAST_SYNC_KEY); } catch { return null; } },
  set: async (v: string) => { try { await SecureStore.setItemAsync(LAST_SYNC_KEY, v); } catch { /* sin persistencia: se reintenta desde 30 días */ } },
  clear: async () => { try { await SecureStore.deleteItemAsync(LAST_SYNC_KEY); } catch { /* nada */ } },
};
export const lastSyncStore = store;

export function chunk<T>(xs: T[], n = BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

/**
 * Sincroniza solo las categorías que el socio aceptó en TranIA (el backend las vuelve a comprobar).
 * Idempotente: reenviar un día actualiza su valor, así que un fallo a medias es seguro de reintentar.
 */
export async function syncHealth(api: HealthApi, provider: HealthProvider | null, now = new Date()): Promise<SyncResult> {
  const empty = { read: 0, saved: 0, skipped: 0, categories: [] as HealthCategory[] };
  if (!provider || !(await provider.available())) return { status: "unavailable", ...empty };
  try {
    const granted = (await api.healthConsents()).filter((c) => c.granted).map((c) => c.category)
      .filter((c) => CATEGORIES.includes(c));
    if (granted.length === 0) return { status: "no_consent", ...empty };
    if (!(await provider.requestAccess(granted))) return { status: "denied", ...empty, categories: granted };

    const last = await store.get();
    const since = last ? addDays(last, -OVERLAP_DAYS) : addDays(dayKey(now), -FIRST_SYNC_DAYS);
    const samples = await provider.read(granted, since);
    let saved = 0, skipped = 0;
    for (const part of chunk(samples)) {
      const r = await api.ingestHealth(part);
      saved += r.saved;
      skipped += r.skipped_no_consent + r.skipped_out_of_range;
    }
    await store.set(dayKey(now)); // solo tras enviar todo
    return { status: "ok", read: samples.length, saved, skipped, categories: granted };
  } catch (e) {
    return { status: "error", ...empty, message: e instanceof Error ? e.message : "Error de sincronización" };
  }
}
