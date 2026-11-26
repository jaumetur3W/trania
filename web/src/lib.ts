import { useCallback, useEffect, useRef, useState } from "react";
import { restAfterSet } from "./setTable";

export const REST_PREFS_KEY = "trania_rest_prefs";
export const DEFAULT_REST_SECONDS = 150;
export const REST_PRESETS = [60, 90, 120, 150, 180] as const;

export interface RestPrefs {
  auto: boolean;
  fixedSeconds: number | null;
}

export const DEFAULT_REST_PREFS: RestPrefs = { auto: true, fixedSeconds: null };

export function restSecondsFor(exerciseRest: number, warmup: boolean, prefs: RestPrefs, rir?: number | null): number {
  if (prefs.fixedSeconds) return warmup ? Math.min(prefs.fixedSeconds, 60) : prefs.fixedSeconds;
  const base = exerciseRest > 0 ? exerciseRest : DEFAULT_REST_SECONDS;
  return restAfterSet(base, { warmup, rir });
}

export function parseRestPrefs(raw: string | null): RestPrefs {
  if (!raw) return DEFAULT_REST_PREFS;
  try {
    const p = JSON.parse(raw) as Partial<RestPrefs>;
    const fixed = typeof p.fixedSeconds === "number" && p.fixedSeconds >= 10 && p.fixedSeconds <= 900 ? Math.round(p.fixedSeconds) : null;
    return { auto: p.auto !== false, fixedSeconds: fixed };
  } catch {
    return DEFAULT_REST_PREFS;
  }
}

export function useRestPrefs() {
  const [prefs, setPrefs] = useState<RestPrefs>(() => {
    try {
      return parseRestPrefs(localStorage.getItem(REST_PREFS_KEY));
    } catch {
      return DEFAULT_REST_PREFS;
    }
  });
  const update = useCallback((next: RestPrefs) => {
    setPrefs(next);
    try { localStorage.setItem(REST_PREFS_KEY, JSON.stringify(next)); } catch { /* sin almacenamiento */ }
  }, []);
  return { prefs, update };
}

/** Cuenta atrás basada en marca de tiempo: start(s), add(s), stop(). Avisa al llegar a 0 (vibración si el dispositivo lo permite). */
export function useCountdown() {
  const [left, setLeft] = useState(0);
  const [running, setRunning] = useState(false);
  const endsAt = useRef<number | null>(null);
  const id = useRef<ReturnType<typeof setInterval> | null>(null);
  const clear = () => { if (id.current) { clearInterval(id.current); id.current = null; } };
  const stop = useCallback(() => { clear(); endsAt.current = null; setRunning(false); setLeft(0); }, []);
  const sync = useCallback(() => {
    if (endsAt.current === null) return;
    const rem = Math.max(0, Math.ceil((endsAt.current - Date.now()) / 1000));
    if (rem <= 0) {
      clear();
      endsAt.current = null;
      setRunning(false);
      setLeft(0);
      try { navigator.vibrate?.(200); } catch { /* sin vibración */ }
    } else {
      setLeft(rem);
    }
  }, []);
  const start = useCallback((seconds: number) => {
    if (seconds <= 0) { stop(); return; }
    clear();
    endsAt.current = Date.now() + seconds * 1000;
    setLeft(seconds);
    setRunning(true);
    id.current = setInterval(sync, 250);
  }, [stop, sync]);
  const add = useCallback((s: number) => {
    if (endsAt.current === null) return;
    const nextEnd = endsAt.current + s * 1000;
    if (nextEnd <= Date.now()) { stop(); return; }
    endsAt.current = nextEnd;
    setLeft(Math.max(1, Math.ceil((nextEnd - Date.now()) / 1000)));
  }, [stop]);
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === "visible") sync(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { document.removeEventListener("visibilitychange", onVis); clear(); };
  }, [sync]);
  return { left, running, start, add, stop };
}

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
export const kg = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} kg`;

/** Mejor estimación para precargar el peso de la siguiente serie. */
export function defaultWeight(sets: { weight_kg: number; is_warmup: boolean }[], suggested: number | null, lastTop: number | null): number {
  const work = sets.filter((s) => !s.is_warmup);
  return work.length ? work[work.length - 1].weight_kg : (suggested ?? lastTop ?? 0);
}
