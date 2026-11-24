/**
 * Adaptador de Apple Salud (HealthKit) con `react-native-health` (APIs y unidades verificadas contra v1.19.0).
 * Solo lectura. Requiere un development build (no funciona en Expo Go) y un iPhone real para datos reales.
 */
import { lastByDay, meanByDay, sleepHoursByDay, sumByDay, toSamples } from "./aggregate";
import type { DailySample, HealthCategory, HealthProvider } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type HK = any;
const SRC = "healthkit" as const;

function load(): HK | null {
  try { return require("react-native-health").default ?? require("react-native-health"); } catch { return null; }
}

const call = <T,>(hk: HK, fn: string, opts: object): Promise<T[]> =>
  new Promise((resolve, reject) => {
    if (typeof hk[fn] !== "function") return resolve([]);
    hk[fn](opts, (err: unknown, res: T[]) => (err ? reject(new Error(String(err))) : resolve(res ?? [])));
  });

type V = { value: number; startDate: string; endDate: string; sourceName?: string };
const pts = (rows: V[], map: (v: number) => number = (v) => v) => rows.map((r) => ({ at: r.endDate ?? r.startDate, v: map(r.value) }));

const PERMISSIONS: Record<HealthCategory, string[]> = {
  body: ["Weight", "BodyFatPercentage", "LeanBodyMass"],
  recovery: ["SleepAnalysis", "RestingHeartRate", "HeartRateVariability"],
  activity: ["StepCount", "ActiveEnergyBurned"],
  nutrition: ["EnergyConsumed", "Protein", "Carbohydrates", "FatTotal", "Fiber", "Water"],
};

export const healthKitProvider: HealthProvider = {
  id: SRC,
  async available() {
    const hk = load();
    if (!hk) return false;
    return new Promise((res) => hk.isAvailable((_e: unknown, ok: boolean) => res(!!ok)));
  },
  async requestAccess(categories) {
    const hk = load();
    if (!hk) return false;
    const read = categories.flatMap((c) => PERMISSIONS[c]);
    return new Promise((res) => hk.initHealthKit({ permissions: { read, write: [] } }, (err: unknown) => res(!err)));
  },
  async read(categories, sinceDay) {
    const hk = load();
    if (!hk) return [];
    const o = { startDate: new Date(`${sinceDay}T00:00:00`).toISOString(), endDate: new Date().toISOString(), ascending: true };
    const out: DailySample[] = [];
    const add = async (fn: () => Promise<DailySample[]>) => { try { out.push(...(await fn())); } catch { /* un tipo sin permiso o sin datos no tumba el resto */ } };
    const dev = (r: V[]) => r.find((x) => x.sourceName)?.sourceName ?? null;

    if (categories.includes("body")) {
      await add(async () => { const r = await call<V>(hk, "getWeightSamples", { ...o, unit: "gram" }); return toSamples(lastByDay(pts(r, (g) => g / 1000)), "weight_kg", SRC, dev(r)); });
      // HealthKit devuelve el % graso como fracción (0–1)
      await add(async () => { const r = await call<V>(hk, "getBodyFatPercentageSamples", o); return toSamples(lastByDay(pts(r, (f) => (f <= 1 ? f * 100 : f))), "body_fat_pct", SRC, dev(r)); });
      await add(async () => { const r = await call<V>(hk, "getLeanBodyMassSamples", { ...o, unit: "gram" }); return toSamples(lastByDay(pts(r, (g) => g / 1000)), "lean_mass_kg", SRC, dev(r)); });
    }
    if (categories.includes("recovery")) {
      await add(async () => {
        const r = await call<V & { value: string }>(hk, "getSleepSamples", o);
        const asleep = r.filter((s) => ["ASLEEP", "CORE", "DEEP", "REM"].includes(String(s.value)));
        // sin etapas (relojes antiguos) HealthKit solo da INBED: mejor eso que nada
        const use = asleep.length ? asleep : r.filter((s) => String(s.value) === "INBED");
        return toSamples(sleepHoursByDay(use.map((s) => ({ start: s.startDate, end: s.endDate }))), "sleep_hours", SRC, dev(r as unknown as V[]), 1);
      });
      await add(async () => { const r = await call<V>(hk, "getRestingHeartRateSamples", o); return toSamples(meanByDay(pts(r)), "resting_hr", SRC, dev(r), 0); });
      // el SDNN llega en segundos
      await add(async () => { const r = await call<V>(hk, "getHeartRateVariabilitySamples", o); return toSamples(meanByDay(pts(r, (s) => s * 1000)), "hrv_ms", SRC, dev(r), 0); });
    }
    if (categories.includes("activity")) {
      await add(async () => { const r = await call<V>(hk, "getDailyStepCountSamples", { ...o, includeManuallyAdded: false }); return toSamples(sumByDay(pts(r)), "steps", SRC, dev(r), 0); });
      await add(async () => { const r = await call<V>(hk, "getActiveEnergyBurned", o); return toSamples(sumByDay(pts(r)), "active_kcal", SRC, dev(r), 0); });
    }
    if (categories.includes("nutrition")) {
      const sums: [string, DailySample["kind"], (v: number) => number, number][] = [
        ["getEnergyConsumedSamples", "calories", (v) => v, 0], ["getProteinSamples", "protein_g", (v) => v, 1],
        ["getCarbohydratesSamples", "carbs_g", (v) => v, 1], ["getTotalFatSamples", "fat_g", (v) => v, 1],
        ["getFiberSamples", "fiber_g", (v) => v, 1], ["getWaterSamples", "water_ml", (l) => l * 1000, 0], // el agua llega en litros
      ];
      for (const [fn, kind, map, round] of sums) {
        await add(async () => { const r = await call<V>(hk, fn, o); return toSamples(sumByDay(pts(r, map)), kind, SRC, dev(r), round); });
      }
    }
    return out;
  },
};
