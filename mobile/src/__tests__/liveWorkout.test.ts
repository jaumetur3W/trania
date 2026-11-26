import type { ExerciseLog } from "../api";
import { formatPlates, nextSetDefaults, plateBreakdown, shareMessage, workoutStats } from "../lib/liveWorkout";
import { DEFAULT_REST_PREFS, parseRestPrefs, remainingSeconds, REST_PRESETS, restSecondsFor } from "../lib/restTimer";

const el = (over: Partial<ExerciseLog> = {}): ExerciseLog => ({
  id: "e1", exercise_id: "x", exercise_name: "Press banca", primary_muscle: "chest", substituted_for_exercise_id: null, position: 1,
  target_sets: 3, reps_min: 6, reps_max: 10, rest_seconds: 120, rir_target: 2, sets: [], last_session: null, best: {},
  suggested_weight_kg: null, suggestion_note: null, ...over,
});
const set = (n: number, weight_kg: number, reps: number, is_warmup = false) => ({
  id: `s${n}`, set_number: n, weight_kg, reps, rir: 2, rpe: null, is_warmup, completed_at: "2026-03-02T10:00:00Z", new_records: [],
});

describe("autocompletado de series", () => {
  it("sin historial usa el máximo del rango y peso 0", () => {
    expect(nextSetDefaults(el())).toEqual({ weight: 0, reps: 10, rir: 2 });
  });

  it("la primera serie copia la misma serie de la sesión anterior", () => {
    const d = nextSetDefaults(el({ last_session: { on: "2026-02-27", sets: [{ reps: 8, weight_kg: 60, rir: 2 }, { reps: 7, weight_kg: 60, rir: 1 }] } }));
    expect(d).toEqual({ weight: 60, reps: 8, rir: 2 });
  });

  it("tras registrar una serie, el peso es el de hoy y las reps las de esa serie en la sesión anterior", () => {
    const d = nextSetDefaults(el({
      sets: [set(1, 62.5, 8)],
      last_session: { on: "2026-02-27", sets: [{ reps: 8, weight_kg: 60, rir: 2 }, { reps: 7, weight_kg: 60, rir: 1 }] },
    }));
    expect(d.weight).toBe(62.5);
    expect(d.reps).toBe(7);
  });

  it("los calentamientos no cuentan y una carga aceptada por el motor manda en la primera serie", () => {
    const d = nextSetDefaults(el({
      sets: [set(0, 20, 10, true)], suggested_weight_kg: 65, suggestion_note: "Recomendación aceptada",
      last_session: { on: "2026-02-27", sets: [{ reps: 8, weight_kg: 60, rir: 2 }] },
    }));
    expect(d).toMatchObject({ weight: 65, reps: 8 });
  });

  it("si ya hay más series que en la sesión anterior, repite la última conocida", () => {
    const d = nextSetDefaults(el({ sets: [set(1, 60, 8), set(2, 60, 8), set(3, 60, 7)], last_session: { on: "x", sets: [{ reps: 6, weight_kg: 55, rir: null }] } }));
    expect(d).toMatchObject({ weight: 60, reps: 6 });
  });
});

describe("calculadora de discos", () => {
  it("100 kg con barra de 20 kg: 40 por lado", () => {
    const b = plateBreakdown(100);
    expect(b.perSide).toEqual([{ plate: 25, count: 1 }, { plate: 15, count: 1 }]);
    expect(b.loadedKg).toBe(100);
    expect(b.remainderKg).toBe(0);
    expect(formatPlates(b)).toBe("1 × 25 kg + 1 × 15 kg");
  });

  it("combina discos pequeños y respeta la barra elegida", () => {
    expect(plateBreakdown(62.5, 15).perSide).toEqual([{ plate: 20, count: 1 }, { plate: 2.5, count: 1 }, { plate: 1.25, count: 1 }]);
    expect(plateBreakdown(60).perSide).toEqual([{ plate: 20, count: 1 }]);
  });

  it("avisa de lo que no se puede cargar con los discos disponibles", () => {
    const b = plateBreakdown(21);
    expect(b.loadedKg).toBe(20);
    expect(b.remainderKg).toBe(1);
  });

  it("solo la barra, pesos por debajo de la barra y entradas inválidas", () => {
    expect(formatPlates(plateBreakdown(20))).toBe("Solo la barra");
    expect(plateBreakdown(15).valid).toBe(false);
    expect(plateBreakdown(Number.NaN).valid).toBe(false);
  });

  it("usa varios discos iguales por lado", () => {
    expect(plateBreakdown(140).perSide).toEqual([{ plate: 25, count: 2 }, { plate: 10, count: 1 }]);
  });
});

describe("temporizador de descanso", () => {
  it("calcula lo que queda a partir de la marca de tiempo (sigue vivo en segundo plano)", () => {
    expect(remainingSeconds(null, 1000)).toBe(0);
    expect(remainingSeconds(91_000, 1_000)).toBe(90);
    expect(remainingSeconds(91_000, 90_500)).toBe(1);
    expect(remainingSeconds(91_000, 200_000)).toBe(0);
  });

  it("respeta el descanso fijo configurado y acorta el de calentamiento", () => {
    expect(REST_PRESETS).toEqual([60, 90, 120, 150, 180]);
    expect(restSecondsFor(150, false, DEFAULT_REST_PREFS)).toBe(150);
    expect(restSecondsFor(180, false, DEFAULT_REST_PREFS)).toBe(180);
    expect(restSecondsFor(0, false, DEFAULT_REST_PREFS)).toBe(150);
    expect(restSecondsFor(150, true, DEFAULT_REST_PREFS)).toBe(60);
    expect(restSecondsFor(150, false, { auto: true, fixedSeconds: 120 })).toBe(120);
    expect(restSecondsFor(150, true, { auto: true, fixedSeconds: 90 })).toBe(60);
    // sin descanso fijo se ajusta a lo que costó la serie; el fijo del usuario manda siempre
    expect(restSecondsFor(120, false, DEFAULT_REST_PREFS, 0)).toBe(150);
    expect(restSecondsFor(120, false, DEFAULT_REST_PREFS, 4)).toBe(105);
    expect(restSecondsFor(120, false, { auto: true, fixedSeconds: 90 }, 0)).toBe(90);
  });

  it("lee preferencias guardadas con tolerancia a datos corruptos", () => {
    expect(parseRestPrefs(null)).toEqual(DEFAULT_REST_PREFS);
    expect(parseRestPrefs("{no json")).toEqual(DEFAULT_REST_PREFS);
    expect(parseRestPrefs('{"auto":false,"fixedSeconds":75}')).toEqual({ auto: false, fixedSeconds: 75 });
    expect(parseRestPrefs('{"fixedSeconds":5}').fixedSeconds).toBeNull();
  });
});

describe("resumen y tarjeta", () => {
  it("usa los datos del servidor y los deriva de las series si faltan", () => {
    expect(workoutStats({ exercises: [], volume_kg: 2400.4, working_sets: 6, duration_seconds: 3500 })).toEqual({ volumeKg: 2400, workingSets: 6, durationMin: 58 });
    const derived = workoutStats({ exercises: [el({ sets: [set(1, 50, 10), set(2, 20, 10, true)] })] });
    expect(derived).toEqual({ volumeKg: 500, workingSets: 1, durationMin: null });
  });

  it("compone el texto para compartir con la marca del gimnasio", () => {
    const msg = shareMessage("Gym Fuerte", "Push", { volumeKg: 2400, workingSets: 6, durationMin: 58 }, ["Press · 1RM estimado"]);
    expect(msg).toContain("Gym Fuerte");
    expect(msg).toContain("58 min");
    expect(msg).toContain("1 marca personal");
  });
});
