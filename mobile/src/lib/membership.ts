import type { Membership } from "../api";

export type MembershipState = "active" | "upcoming" | "expired" | "cancelled";

const DAY_MS = 86_400_000;
/** Fecha «YYYY-MM-DD» como instante local; `endOfDay` la lleva a las 23:59:59. */
const at = (iso: string, endOfDay: boolean) => new Date(`${iso}T${endOfDay ? "23:59:59" : "00:00:00"}`);

/** Días que quedan hasta el final (inclusive) de la fecha de fin. Nunca negativo. */
export function daysLeft(endDate: string, now: Date = new Date()): number {
  const diff = at(endDate, true).getTime() - now.getTime();
  return Math.max(0, Math.ceil(diff / DAY_MS));
}

/** Estado efectivo calculado con fechas (el API puede tardar en marcar «expired»). */
export function membershipState(m: Pick<Membership, "status" | "start_date" | "end_date">, now: Date = new Date()): MembershipState {
  if (m.status === "cancelled") return "cancelled";
  if (at(m.end_date, true).getTime() < now.getTime()) return "expired";
  if (at(m.start_date, false).getTime() > now.getTime()) return "upcoming";
  return "active";
}

/** Duración total en días del periodo (inclusive). */
export function totalDays(m: Pick<Membership, "start_date" | "end_date">): number {
  return Math.max(1, Math.round((at(m.end_date, false).getTime() - at(m.start_date, false).getTime()) / DAY_MS) + 1);
}

/** Días consumidos del periodo, acotado a [0, total]. */
export function elapsedDays(m: Pick<Membership, "start_date" | "end_date">, now: Date = new Date()): number {
  const total = totalDays(m);
  return Math.min(total, Math.max(0, total - daysLeft(m.end_date, now)));
}

/** Membresía vigente a mostrar: prioriza la de acceso; entre varias, la que termina más tarde. */
export function currentMembership(list: Membership[], now: Date = new Date()): Membership | null {
  const active = list.filter((m) => membershipState(m, now) === "active");
  const pool = active.filter((m) => m.category === "access");
  const cand = pool.length ? pool : active;
  return cand.sort((a, b) => b.end_date.localeCompare(a.end_date))[0] ?? null;
}
