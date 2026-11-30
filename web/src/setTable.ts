/** Tabla de series al estilo Hevy: una fila por serie (planificada o hecha) con SERIE · ANTERIOR · KG · REPS · RIR · ✓.
 *  Lógica pura compartida con mobile/src/lib/setTable.ts (mantener las dos iguales). */

export interface SetLike { id: string; set_number: number; reps: number; weight_kg: number; rir: number | null; is_warmup: boolean }
export interface ExerciseLike {
  sets: SetLike[]; target_sets: number; reps_min: number; reps_max: number; rir_target: number;
  last_session: { sets: { reps: number; weight_kg: number; rir: number | null }[] } | null;
  suggested_weight_kg: number | null; suggestion_note: string | null;
}
export interface LoadHint { from_kg: number; to_kg: number; reps_min: number; reps_max: number; message: string }

export interface TableRow {
  /** Estable mientras la fila no cambia de posición: «w2» = 3.ª serie de trabajo, «c0» = 1.er calentamiento. */
  key: string;
  kind: "logged" | "pending";
  warmup: boolean;
  /** «1», «2»… para series de trabajo y «C» para calentamiento. */
  label: string;
  set?: SetLike;
  /** Lo que hizo la última vez en esta misma serie, p. ej. «60×8». */
  previous: string | null;
}
export interface Draft { weight: string; reps: string; rir: string }

const fmt = (n: number) => String(Math.round(n * 100) / 100);
const working = (el: ExerciseLike) => el.sets.filter((s) => !s.is_warmup);

/** Filas: calentamientos pendientes → series hechas (en orden) → series de trabajo pendientes (hasta el objetivo + las añadidas
 *  − las eliminadas: `extraWork` es negativo si se han quitado más de las que se han añadido). */
export function buildRows(el: ExerciseLike, extraWork = 0, pendingWarm = 0): TableRow[] {
  const prev = el.last_session?.sets ?? [];
  const rows: TableRow[] = [];
  let w = 0, c = 0;
  for (let i = 0; i < pendingWarm; i++) rows.push({ key: `c${c++}`, kind: "pending", warmup: true, label: "C", previous: null });
  for (const s of el.sets) {
    if (s.is_warmup) rows.push({ key: `c${c++}`, kind: "logged", warmup: true, label: "C", set: s, previous: null });
    else { const p = prev[w]; rows.push({ key: `w${w}`, kind: "logged", warmup: false, label: String(w + 1), set: s, previous: p ? `${fmt(p.weight_kg)}×${p.reps}` : null }); w++; }
  }
  const pending = Math.max(0, Math.max(0, el.target_sets - working(el).length) + extraWork);
  for (let i = 0; i < pending; i++) {
    const p = prev[w];
    rows.push({ key: `w${w}`, kind: "pending", warmup: false, label: String(w + 1), previous: p ? `${fmt(p.weight_kg)}×${p.reps}` : null });
    w++;
  }
  return rows;
}

/** Nuevo `extraWork` al eliminar una serie de trabajo, para que su fila desaparezca de la tabla. Al borrar una ya hecha
 *  dentro del objetivo, esta no debe reaparecer como pendiente; por encima del objetivo no hay nada que descontar. */
export function extraAfterRemove(el: ExerciseLike, row: TableRow, extraWork: number): number {
  if (row.warmup) return extraWork;
  return row.kind === "pending" || working(el).length <= el.target_sets ? extraWork - 1 : extraWork;
}

/** Valores con los que se rellena una fila pendiente (el usuario los puede cambiar):
 *  peso → la última serie de hoy, o la sugerida, o la de la serie equivalente de la última vez;
 *  reps → la misma serie de la última vez (para batirla), o la última de hoy, o el máximo del rango;
 *  si hay una pista de subida de peso aplicada, manda ella (peso nuevo y vuelta al mínimo del rango). */
export function pendingDraft(el: ExerciseLike, row: TableRow, applied: LoadHint | null = null): Draft {
  if (row.warmup) {
    const w = el.sets.filter((s) => s.is_warmup).slice(-1)[0];
    return { weight: fmt(w?.weight_kg ?? 0), reps: String(w?.reps ?? 10), rir: "" };
  }
  const n = Number(row.key.slice(1));
  const prev = el.last_session?.sets ?? [];
  const today = working(el);
  const last = today[today.length - 1];
  const prevSame = prev[Math.min(n, Math.max(prev.length - 1, 0))];
  const prevTop = prev.length ? Math.max(...prev.map((s) => s.weight_kg)) : null;
  if (applied) return { weight: fmt(applied.to_kg), reps: String(applied.reps_min), rir: String(last?.rir ?? el.rir_target) };
  const weight = last?.weight_kg ?? (el.suggestion_note ? el.suggested_weight_kg : null) ?? prevSame?.weight_kg ?? el.suggested_weight_kg ?? prevTop ?? 0;
  const reps = prevSame?.reps ?? last?.reps ?? el.reps_max;
  return { weight: fmt(weight), reps: String(reps), rir: String(last?.rir ?? prevSame?.rir ?? el.rir_target) };
}

/** Valores que se envían al API para una fila (acepta coma decimal). `null` si no son válidos. */
export function parseDraft(d: Draft, warmup: boolean): { reps: number; weight_kg: number; rir: number | null; is_warmup: boolean } | null {
  const reps = Math.round(Number(d.reps));
  const weight = Number(d.weight.replace(",", "."));
  if (!Number.isFinite(reps) || reps < 1 || reps > 100 || !Number.isFinite(weight) || weight < 0 || weight > 1000) return null;
  const rirRaw = d.rir.trim();
  const rir = warmup || rirRaw === "" ? null : Math.round(Number(rirRaw));
  if (rir !== null && (!Number.isFinite(rir) || rir < 0 || rir > 10)) return null;
  return { reps, weight_kg: weight, rir, is_warmup: warmup };
}

/** Descanso tras registrar una serie: parte del que prescribe la rutina y lo ajusta a lo que costó la serie.
 *  Calentamiento: corto. Al fallo (RIR 0) hace falta más; con mucho margen (RIR ≥ 3) basta menos. */
export function restAfterSet(base: number, opts: { warmup: boolean; rir?: number | null }): number {
  if (opts.warmup) return Math.max(30, Math.min(base, 60));
  const rir = opts.rir;
  if (rir == null) return base;
  if (rir <= 0) return Math.min(300, base + 30);
  if (rir >= 3) return Math.max(45, base - 15);
  return base;
}
