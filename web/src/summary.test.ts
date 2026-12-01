import { describe, expect, it } from "vitest";
import { durationLabel, summarize, type LogLike } from "./summary";

const set = (weight_kg: number, reps: number, is_warmup = false) => ({ weight_kg, reps, is_warmup });
const ex = (id: string, name: string, target: number, sets: ReturnType<typeof set>[], last?: { reps: number; weight_kg: number }[]) =>
  ({ id, exercise_name: name, primary_muscle: "chest", target_sets: target, sets, last_session: last ? { sets: last } : null });
const log = (exercises: LogLike["exercises"], over: Partial<LogLike> = {}): LogLike =>
  ({ started_at: "2026-12-01T10:00:00Z", finished_at: "2026-12-01T10:47:30Z", feeling: 4, new_records: [], exercises, ...over });

describe("resumen de la sesión", () => {
  it("suma volumen, series y repeticiones de trabajo (sin el calentamiento) y mide la duración", () => {
    const s = summarize(log([ex("a", "Press", 3, [set(20, 15, true), set(60, 10), set(60, 9), set(62.5, 8)]), ex("b", "Remo", 2, [set(50, 10), set(50, 10)])]));
    expect(s.sets).toBe(5);
    expect(s.reps).toBe(47);
    expect(s.volume).toBe(60 * 10 + 60 * 9 + 62.5 * 8 + 50 * 20);   // 2640
    expect(s.seconds).toBe(47 * 60 + 30);
    expect(s.completion).toBe(100);
    expect(s.exercisesDone).toBe(2);
  });

  it("la mejor serie es la más pesada; compara con la última vez y marca lo incompleto", () => {
    const s = summarize(log([ex("a", "Press", 4, [set(60, 10), set(62.5, 6), set(62.5, 8)], [{ weight_kg: 60, reps: 10 }, { weight_kg: 57.5, reps: 10 }])]));
    const e = s.exercises[0];
    expect(e.top).toEqual({ weight_kg: 62.5, reps: 8 });       // a igual peso, más repeticiones
    expect(e.deltaKg).toBe(2.5);
    expect(e.complete).toBe(false);
    expect(e.done).toBe(3);
    expect(s.completion).toBe(75);                              // 3 de 4 series previstas
  });

  it("separa los ejercicios sin registrar y no se pasa del 100 % con series extra", () => {
    const s = summarize(log([ex("a", "Press", 2, [set(60, 10), set(60, 10), set(60, 10)]), ex("b", "Remo", 3, [])]));
    expect(s.skipped).toEqual(["Remo"]);
    expect(s.exercisesTotal).toBe(2);
    expect(s.completion).toBe(40);                              // 2 de 5: la serie extra no suma
    expect(summarize(log([ex("a", "Press", 2, [set(60, 10), set(60, 10), set(60, 10)])])).completion).toBe(100);
  });

  it("sin referencia de la última vez no hay diferencia", () => {
    expect(summarize(log([ex("a", "Press", 1, [set(60, 10)])])).exercises[0].deltaKg).toBeNull();
  });

  it("formatea la duración", () => {
    expect(durationLabel(35)).toBe("35 s");
    expect(durationLabel(42 * 60)).toBe("42 min");
    expect(durationLabel(65 * 60)).toBe("1 h 05 min");
    expect(durationLabel(null)).toBe("—");
  });
});
