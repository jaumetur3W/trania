/**
 * Temporizador de descanso basado en una MARCA DE TIEMPO (no en un contador): sigue siendo correcto aunque la app
 * pase a segundo plano o el sistema pause los intervalos. El aviso al terminar es una notificación local programada.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Vibration } from "react-native";
import * as SecureStore from "expo-secure-store";
import { cancelRestNotification, scheduleRestNotification } from "./notifications";
import { restAfterSet } from "./setTable";

export const REST_PREFS_KEY = "trania_rest_prefs";
export const DEFAULT_REST_SECONDS = 150;
export const REST_PRESETS = [60, 90, 120, 150, 180] as const;

export interface RestPrefs {
  /** Arrancar solo al registrar una serie. */
  auto: boolean;
  /** Descanso fijo en segundos para todas las series; null = el del ejercicio. */
  fixedSeconds: number | null;
}
export const DEFAULT_REST_PREFS: RestPrefs = { auto: true, fixedSeconds: null };

export const remainingSeconds = (endsAt: number | null, now: number): number =>
  endsAt === null ? 0 : Math.max(0, Math.ceil((endsAt - now) / 1000));

/** Descanso tras una serie. El fijo del usuario manda; si no, el de la rutina ajustado a lo que costó la serie
 *  (al fallo +30 s; con mucho margen −15 s; calentamiento: corto). */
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
  const [prefs, setPrefs] = useState<RestPrefs>(DEFAULT_REST_PREFS);
  useEffect(() => {
    SecureStore.getItemAsync(REST_PREFS_KEY).then((r) => setPrefs(parseRestPrefs(r))).catch(() => undefined);
  }, []);
  const update = useCallback((next: RestPrefs) => {
    setPrefs(next);
    SecureStore.setItemAsync(REST_PREFS_KEY, JSON.stringify(next)).catch(() => undefined);
  }, []);
  return { prefs, update };
}

export function useRestTimer() {
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const notifId = useRef<string | null>(null);

  const clearNotification = useCallback(() => {
    const id = notifId.current;
    notifId.current = null;
    if (id) void cancelRestNotification(id);
  }, []);

  const arm = useCallback((end: number) => {
    clearNotification();
    setEndsAt(end);
    setNow(Date.now());
    const seconds = Math.ceil((end - Date.now()) / 1000);
    void scheduleRestNotification(seconds).then((id) => {
      // Si mientras tanto se omitió/reprogramó el descanso, la notificación ya no corresponde.
      if (id) notifId.current = id;
    });
  }, [clearNotification]);

  const start = useCallback((seconds: number) => arm(Date.now() + seconds * 1000), [arm]);
  const stop = useCallback(() => { clearNotification(); setEndsAt(null); }, [clearNotification]);
  const add = useCallback((seconds: number) => {
    if (endsAt === null) return;
    const nextEnd = endsAt + seconds * 1000;
    if (nextEnd <= Date.now()) stop();
    else arm(nextEnd);
  }, [arm, endsAt, stop]);

  useEffect(() => {
    if (endsAt === null) return;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (t >= endsAt) {
        try { Vibration.vibrate(300); } catch { /* sin vibración */ }
        setEndsAt(null);
      }
    };
    const id = setInterval(tick, 500);
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") tick(); });
    return () => { clearInterval(id); sub.remove(); };
  }, [endsAt]);

  useEffect(() => clearNotification, [clearNotification]);

  return { secondsLeft: remainingSeconds(endsAt, now), start, add, stop };
}
