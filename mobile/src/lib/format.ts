export const money = (cents: number, currency = "EUR") =>
  new Intl.NumberFormat("es-ES", { style: "currency", currency }).format(cents / 100);

export const dateFmt = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });

export const dateTimeFmt = (iso: string) =>
  new Date(iso).toLocaleString("es-ES", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const timeFmt = (iso: string) => new Date(iso).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });

export const mmss = (sec: number) => {
  const m = Math.floor(Math.max(0, sec) / 60);
  const s = Math.floor(Math.max(0, sec) % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
};

export const kg = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} kg`;

/** Precargar el peso de la siguiente serie a partir del historial o sugerencia */
export function defaultWeight(sets: { weight_kg: number; is_warmup: boolean }[], suggested: number | null, lastTop: number | null): number {
  const work = sets.filter((s) => !s.is_warmup);
  return work.length ? work[work.length - 1].weight_kg : (suggested ?? lastTop ?? 0);
}

export const initials = (first: string, last: string) => `${first[0] ?? ""}${last[0] ?? ""}`.toUpperCase();
