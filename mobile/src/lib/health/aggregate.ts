/** Helpers puros de agregación diaria (probados en jest; los adaptadores nativos solo los usan). */

export const pad = (n: number) => String(n).padStart(2, "0");

/** YYYY-MM-DD en hora LOCAL (no UTC): un peso de las 23:50 pertenece al día en que el usuario lo vivió. */
export function dayKey(d: Date | string | number): string {
  const x = new Date(d);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return dayKey(new Date(y!, m! - 1, d! + n));
}

/** Acepta número o `{ value }` / `{ inKilograms }`… y devuelve un número finito o null. */
export function num(x: unknown): number | null {
  if (typeof x === "number") return Number.isFinite(x) ? x : null;
  if (x && typeof x === "object") {
    const o = x as Record<string, unknown>;
    for (const k of ["value", "inKilograms", "inGrams", "inKilocalories", "inMilliliters", "inPercent"]) {
      if (typeof o[k] === "number" && Number.isFinite(o[k])) return o[k] as number;
    }
  }
  return null;
}

type Pt = { at: string | number | Date; v: number };

/** Suma por día (pasos, calorías, macros). */
export function sumByDay(pts: Pt[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const p of pts) out.set(dayKey(p.at), (out.get(dayKey(p.at)) ?? 0) + p.v);
  return out;
}

/** Última lectura del día (peso, % graso: la última pesada manda). */
export function lastByDay(pts: Pt[]): Map<string, number> {
  const out = new Map<string, number>();
  [...pts].sort((a, b) => +new Date(a.at) - +new Date(b.at)).forEach((p) => out.set(dayKey(p.at), p.v));
  return out;
}

/** Media por día (pulso en reposo, HRV). */
export function meanByDay(pts: Pt[]): Map<string, number> {
  const acc = new Map<string, { s: number; n: number }>();
  for (const p of pts) {
    const k = dayKey(p.at);
    const a = acc.get(k) ?? { s: 0, n: 0 };
    acc.set(k, { s: a.s + p.v, n: a.n + 1 });
  }
  return new Map([...acc].map(([k, a]) => [k, a.s / a.n]));
}

/**
 * Horas dormidas por día de DESPERTAR (la noche del lunes al martes cuenta para el martes).
 * Une intervalos solapados para no contar dos veces lo que reportan reloj y móvil a la vez.
 */
export function sleepHoursByDay(intervals: { start: string | number | Date; end: string | number | Date }[]): Map<string, number> {
  const sorted = intervals.map((i) => [+new Date(i.start), +new Date(i.end)] as [number, number])
    .filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const iv of sorted) {
    const last = merged[merged.length - 1];
    if (last && iv[0] <= last[1]) last[1] = Math.max(last[1], iv[1]);
    else merged.push([...iv]);
  }
  const out = new Map<string, number>();
  for (const [s, e] of merged) out.set(dayKey(e), (out.get(dayKey(e)) ?? 0) + (e - s) / 3_600_000);
  return out;
}

export function toSamples<K extends string>(
  m: Map<string, number>, kind: K, source: "healthkit" | "health_connect", device: string | null, round = 1,
): { kind: K; day: string; value: number; source: "healthkit" | "health_connect"; device: string | null }[] {
  const f = 10 ** round;
  return [...m].map(([day, v]) => ({ kind, day, value: Math.round(v * f) / f, source, device }));
}

// --- Conversión de unidades de Health Connect ({ value, unit }) a las del backend ---
type Q = { value?: number; unit?: string } | null | undefined;
const MASS_TO_G: Record<string, number> = { grams: 1, kilograms: 1000, milligrams: 0.001, micrograms: 1e-6, ounces: 28.3495, pounds: 453.592 };
const ENERGY_TO_KCAL: Record<string, number> = { kilocalories: 1, calories: 0.001, kilojoules: 0.239006, joules: 0.000239006 };
const VOLUME_TO_ML: Record<string, number> = { milliliters: 1, liters: 1000, fluidOuncesUs: 29.5735 };

function conv(q: Q, table: Record<string, number>): number | null {
  if (!q || typeof q.value !== "number" || !Number.isFinite(q.value)) return null;
  const f = table[q.unit ?? ""];
  return f === undefined ? null : q.value * f;
}
export const gramsOf = (q: Q) => conv(q, MASS_TO_G);
export const kgOf = (q: Q) => { const g = gramsOf(q); return g === null ? null : g / 1000; };
export const kcalOf = (q: Q) => conv(q, ENERGY_TO_KCAL);
export const mlOf = (q: Q) => conv(q, VOLUME_TO_ML);
