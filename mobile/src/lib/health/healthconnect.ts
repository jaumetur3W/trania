/**
 * Adaptador de Health Connect (Android) con `react-native-health-connect` (APIs verificadas contra v4.1.3).
 * Solo lectura. Requiere un development build y Health Connect instalado (integrado desde Android 14).
 */
import { gramsOf, kcalOf, kgOf, lastByDay, meanByDay, mlOf, num, sleepHoursByDay, sumByDay, toSamples } from "./aggregate";
import type { DailySample, HealthCategory, HealthProvider } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type HC = any;
const SRC = "health_connect" as const;
const SDK_AVAILABLE = 3;
const PAGE = 1000;

function load(): HC | null {
  try { return require("react-native-health-connect"); } catch { return null; }
}

const RECORDS: Record<HealthCategory, string[]> = {
  body: ["Weight", "BodyFat", "LeanBodyMass", "BodyWaterMass"],
  recovery: ["SleepSession", "RestingHeartRate", "HeartRateVariabilityRmssd"],
  activity: ["Steps", "ActiveCaloriesBurned"],
  nutrition: ["Nutrition", "Hydration"],
};

async function readAll(hc: HC, recordType: string, sinceDay: string): Promise<any[]> {
  const out: any[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < 20; i++) { // tope de seguridad: 20 000 registros
    const r = await hc.readRecords(recordType, {
      timeRangeFilter: { operator: "between", startTime: new Date(`${sinceDay}T00:00:00`).toISOString(), endTime: new Date().toISOString() },
      pageSize: PAGE, pageToken,
    });
    out.push(...(r?.records ?? []));
    if (!r?.pageToken || (r?.records ?? []).length < PAGE) break;
    pageToken = r.pageToken;
  }
  return out;
}

const origin = (rows: any[]) => rows.find((r) => r?.metadata?.dataOrigin)?.metadata?.dataOrigin ?? null;
const instant = (rows: any[], f: (r: any) => number | null) =>
  rows.flatMap((r) => { const v = f(r); return v === null ? [] : [{ at: r.time ?? r.startTime, v }]; });
const interval = (rows: any[], f: (r: any) => number | null) =>
  rows.flatMap((r) => { const v = f(r); return v === null ? [] : [{ at: r.endTime ?? r.startTime, v }]; });

export const healthConnectProvider: HealthProvider = {
  id: SRC,
  async available() {
    const hc = load();
    if (!hc) return false;
    try { return (await hc.getSdkStatus()) === SDK_AVAILABLE; } catch { return false; }
  },
  async requestAccess(categories) {
    const hc = load();
    if (!hc) return false;
    try {
      if (!(await hc.initialize())) return false;
      const wanted = categories.flatMap((c) => RECORDS[c]).map((recordType) => ({ accessType: "read", recordType }));
      const granted: { recordType: string }[] = await hc.requestPermission(wanted);
      return granted.length > 0; // basta con alguno: lo que falte simplemente no se lee
    } catch { return false; }
  },
  async read(categories, sinceDay) {
    const hc = load();
    if (!hc) return [];
    const out: DailySample[] = [];
    const add = async (type: string, fn: (rows: any[]) => DailySample[]) => {
      try { out.push(...fn(await readAll(hc, type, sinceDay))); } catch { /* sin permiso o sin datos: se omite */ }
    };

    if (categories.includes("body")) {
      await add("Weight", (r) => toSamples(lastByDay(instant(r, (x) => kgOf(x.weight))), "weight_kg", SRC, origin(r)));
      await add("BodyFat", (r) => toSamples(lastByDay(instant(r, (x) => num(x.percentage))), "body_fat_pct", SRC, origin(r)));
      await add("LeanBodyMass", (r) => toSamples(lastByDay(instant(r, (x) => kgOf(x.mass))), "lean_mass_kg", SRC, origin(r)));
      // BodyWaterMass es una masa (kg): el backend espera % del peso, así que no se envía aquí.
    }
    if (categories.includes("recovery")) {
      await add("SleepSession", (r) => toSamples(sleepHoursByDay(r.map((x) => ({ start: x.startTime, end: x.endTime }))), "sleep_hours", SRC, origin(r)));
      await add("RestingHeartRate", (r) => toSamples(meanByDay(instant(r, (x) => num(x.beatsPerMinute))), "resting_hr", SRC, origin(r), 0));
      await add("HeartRateVariabilityRmssd", (r) => toSamples(meanByDay(instant(r, (x) => num(x.heartRateVariabilityMillis))), "hrv_ms", SRC, origin(r), 0));
    }
    if (categories.includes("activity")) {
      await add("Steps", (r) => toSamples(sumByDay(interval(r, (x) => num(x.count))), "steps", SRC, origin(r), 0));
      await add("ActiveCaloriesBurned", (r) => toSamples(sumByDay(interval(r, (x) => kcalOf(x.energy))), "active_kcal", SRC, origin(r), 0));
    }
    if (categories.includes("nutrition")) {
      await add("Nutrition", (r) => {
        const o = origin(r);
        const sum = (kind: DailySample["kind"], f: (x: any) => number | null, round = 1) => toSamples(sumByDay(interval(r, f)), kind, SRC, o, round);
        return [
          ...sum("calories", (x) => kcalOf(x.energy), 0), ...sum("protein_g", (x) => gramsOf(x.protein)),
          ...sum("carbs_g", (x) => gramsOf(x.totalCarbohydrate)), ...sum("fat_g", (x) => gramsOf(x.totalFat)),
          ...sum("fiber_g", (x) => gramsOf(x.dietaryFiber)),
        ];
      });
      await add("Hydration", (r) => toSamples(sumByDay(interval(r, (x) => mlOf(x.volume))), "water_ml", SRC, origin(r), 0));
    }
    return out;
  },
};
