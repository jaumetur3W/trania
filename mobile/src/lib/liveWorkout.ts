/** Lógica pura del modo entrenamiento en vivo: autocompletado, calculadora de discos y resumen. Sin React ni nativos. */
import type { ExerciseLog } from "../api";

export interface SetDefaults {
  weight: number;
  reps: number;
  rir: number | null;
}

/**
 * Valores de la próxima serie de trabajo (fricción cero: el socio solo pulsa «Registrar»).
 * - Peso: la última serie de hoy; si es la primera, la carga aceptada por el motor; si no, la misma serie de la sesión anterior.
 * - Reps: la misma serie de la sesión anterior (para batirla); si no hay, la última de hoy o el máximo del rango.
 */
export function nextSetDefaults(el: ExerciseLog): SetDefaults {
  const today = el.sets.filter((s) => !s.is_warmup);
  const prev = el.last_session?.sets ?? [];
  const n = today.length;
  const lastToday = today[n - 1];
  const prevSame = prev[Math.min(n, Math.max(prev.length - 1, 0))];
  const prevTop = prev.length ? Math.max(...prev.map((s) => s.weight_kg)) : null;

  const weight = lastToday?.weight_kg ?? (el.suggestion_note ? el.suggested_weight_kg : null) ?? prevSame?.weight_kg ?? el.suggested_weight_kg ?? prevTop ?? 0;
  const reps = prevSame?.reps ?? lastToday?.reps ?? el.reps_max;
  return { weight, reps, rir: lastToday?.rir ?? prevSame?.rir ?? el.rir_target };
}

export const BAR_WEIGHTS = [20, 15, 10] as const;
export const DEFAULT_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25] as const;

export interface PlateBreakdown {
  /** Discos por lado, de mayor a menor. */
  perSide: { plate: number; count: number }[];
  /** Peso realmente cargable con esos discos (barra incluida). */
  loadedKg: number;
  /** Lo que falta (o sobra) respecto al objetivo por no haber discos tan pequeños. */
  remainderKg: number;
  valid: boolean;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Qué discos poner por lado para cargar `totalKg` con una barra de `barKg`. */
export function plateBreakdown(totalKg: number, barKg = 20, plates: readonly number[] = DEFAULT_PLATES): PlateBreakdown {
  if (!Number.isFinite(totalKg) || totalKg < barKg) {
    return { perSide: [], loadedKg: Number.isFinite(totalKg) && totalKg > 0 ? round2(barKg) : 0, remainderKg: round2(Math.max(0, totalKg - barKg)), valid: false };
  }
  let side = round2((totalKg - barKg) / 2);
  const perSide: { plate: number; count: number }[] = [];
  for (const plate of [...plates].sort((a, b) => b - a)) {
    const count = Math.floor(round2(side / plate + 1e-9));
    if (count > 0) {
      perSide.push({ plate, count });
      side = round2(side - count * plate);
    }
  }
  const loaded = round2(barKg + 2 * perSide.reduce((a, p) => a + p.plate * p.count, 0));
  return { perSide, loadedKg: loaded, remainderKg: round2(totalKg - loaded), valid: true };
}

export function formatPlates(b: PlateBreakdown): string {
  return b.perSide.length ? b.perSide.map((p) => `${p.count} × ${p.plate} kg`).join(" + ") : "Solo la barra";
}

export interface WorkoutStats {
  volumeKg: number;
  workingSets: number;
  durationMin: number | null;
}

/** Cifras del resumen: usa lo calculado por el servidor y, si falta, lo deriva de las series. */
export function workoutStats(log: { exercises: ExerciseLog[]; volume_kg?: number; working_sets?: number; duration_seconds?: number | null }): WorkoutStats {
  const work = log.exercises.flatMap((e) => e.sets.filter((s) => !s.is_warmup));
  return {
    volumeKg: Math.round(log.volume_kg ?? work.reduce((a, s) => a + s.weight_kg * s.reps, 0)),
    workingSets: log.working_sets ?? work.length,
    durationMin: log.duration_seconds != null ? Math.max(1, Math.round(log.duration_seconds / 60)) : null,
  };
}

export function shareMessage(brandName: string, sessionName: string, stats: WorkoutStats, records: string[]): string {
  const bits = [`${stats.volumeKg.toLocaleString("es-ES")} kg levantados`, `${stats.workingSets} series`];
  if (stats.durationMin != null) bits.push(`${stats.durationMin} min`);
  const pr = records.length ? ` · ${records.length} ${records.length === 1 ? "marca personal" : "marcas personales"}` : "";
  return `${sessionName} con ${brandName}: ${bits.join(" · ")}${pr} 💪`;
}
