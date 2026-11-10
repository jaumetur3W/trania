import { useCallback, useEffect, useRef, useState } from "react";

/** Cuenta atrás con control: start(s), add(s), stop(). Avisa al llegar a 0 (vibración si el dispositivo lo permite). */
export function useCountdown() {
  const [left, setLeft] = useState(0);
  const [running, setRunning] = useState(false);
  const id = useRef<ReturnType<typeof setInterval> | null>(null);
  const clear = () => { if (id.current) { clearInterval(id.current); id.current = null; } };
  const stop = useCallback(() => { clear(); setRunning(false); setLeft(0); }, []);
  const start = useCallback((seconds: number) => {
    clear(); setLeft(seconds); setRunning(true);
    id.current = setInterval(() => setLeft((l) => {
      if (l <= 1) { clear(); setRunning(false); try { navigator.vibrate?.(200); } catch { /* sin vibración */ } return 0; }
      return l - 1;
    }), 1000);
  }, []);
  const add = useCallback((s: number) => setLeft((l) => Math.max(0, l + s)), []);
  useEffect(() => clear, []);
  return { left, running, start, add, stop };
}

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
export const kg = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} kg`;

/** Mejor estimación para precargar el peso de la siguiente serie. */
export function defaultWeight(sets: { weight_kg: number; is_warmup: boolean }[], suggested: number | null, lastTop: number | null): number {
  const work = sets.filter((s) => !s.is_warmup);
  return work.length ? work[work.length - 1].weight_kg : (suggested ?? lastTop ?? 0);
}
