import { describe, expect, it } from "vitest";
import { buildRows, parseDraft, pendingDraft, restAfterSet, type ExerciseLike, type SetLike } from "./setTable";

const set = (n: number, weight_kg: number, reps: number, over: Partial<SetLike> = {}): SetLike =>
  ({ id: `s${n}`, set_number: n, weight_kg, reps, rir: 2, is_warmup: false, ...over });
const ex = (over: Partial<ExerciseLike> = {}): ExerciseLike => ({
  sets: [], target_sets: 3, reps_min: 8, reps_max: 10, rir_target: 2, last_session: null, suggested_weight_kg: null, suggestion_note: null, ...over,
});
const LAST = { sets: [{ reps: 8, weight_kg: 60, rir: 2 }, { reps: 8, weight_kg: 60, rir: 2 }, { reps: 7, weight_kg: 57.5, rir: 1 }] };

describe("filas de la tabla", () => {
  it("sin series hechas: una fila pendiente por serie objetivo, con lo que hizo la última vez", () => {
    const rows = buildRows(ex({ last_session: LAST }));
    expect(rows.map((r) => [r.key, r.kind, r.label, r.previous])).toEqual([
      ["w0", "pending", "1", "60×8"], ["w1", "pending", "2", "60×8"], ["w2", "pending", "3", "57.5×7"],
    ]);
  });

  it("las series hechas van primero y las pendientes se reducen; los calentamientos se marcan «C» y no cuentan", () => {
    const rows = buildRows(ex({ last_session: LAST, sets: [set(1, 20, 10, { is_warmup: true }), set(2, 60, 8)] }));
    expect(rows.map((r) => `${r.kind}:${r.label}`)).toEqual(["logged:C", "logged:1", "pending:2", "pending:3"]);
    expect(rows[1].previous).toBe("60×8");
  });

  it("cumplido el objetivo no sobran filas, y se pueden añadir series extra y calentamientos", () => {
    const done = ex({ sets: [set(1, 60, 8), set(2, 60, 8), set(3, 60, 8)] });
    expect(buildRows(done).every((r) => r.kind === "logged")).toBe(true);
    const more = buildRows(done, 2, 1);
    expect(more.map((r) => `${r.kind}:${r.label}`)).toEqual(["pending:C", "logged:1", "logged:2", "logged:3", "pending:4", "pending:5"]);
    expect(more.find((r) => r.kind === "pending" && r.label === "C")?.warmup).toBe(true);
  });

  it("las claves no cambian cuando una fila pendiente pasa a hecha", () => {
    const before = buildRows(ex({ last_session: LAST })).map((r) => r.key);
    const after = buildRows(ex({ last_session: LAST, sets: [set(1, 60, 8)] })).map((r) => r.key);
    expect(after).toEqual(before);
  });
});

describe("valores por defecto de una fila pendiente", () => {
  it("sin historial: peso 0, repeticiones del máximo del rango y RIR objetivo", () => {
    const e = ex();
    expect(pendingDraft(e, buildRows(e)[0])).toEqual({ weight: "0", reps: "10", rir: "2" });
  });

  it("con historial: la misma serie de la última vez (para batirla)", () => {
    const e = ex({ last_session: LAST });
    const rows = buildRows(e);
    expect(pendingDraft(e, rows[0])).toEqual({ weight: "60", reps: "8", rir: "2" });
    expect(pendingDraft(e, rows[2])).toEqual({ weight: "57.5", reps: "7", rir: "1" });
  });

  it("tras hacer una serie, el peso de las siguientes sigue a la última de hoy", () => {
    const e = ex({ last_session: LAST, sets: [set(1, 65, 8)] });
    const rows = buildRows(e);
    expect(pendingDraft(e, rows[1]).weight).toBe("65");
  });

  it("la carga sugerida con nota (recomendación aceptada) manda sobre la última vez", () => {
    const e = ex({ last_session: LAST, suggested_weight_kg: 62.5, suggestion_note: "Recomendación aceptada" });
    expect(pendingDraft(e, buildRows(e)[0]).weight).toBe("62.5");
  });

  it("una pista de subida aplicada fija el peso nuevo y vuelve al mínimo del rango", () => {
    const e = ex({ last_session: LAST, sets: [set(1, 60, 10)] });
    const hint = { from_kg: 60, to_kg: 62.5, reps_min: 8, reps_max: 10, message: "x" };
    expect(pendingDraft(e, buildRows(e)[1], hint)).toEqual({ weight: "62.5", reps: "8", rir: "2" });
  });

  it("los calentamientos no llevan RIR y recuerdan el último", () => {
    const e = ex({ sets: [set(1, 20, 12, { is_warmup: true })] });
    const warm = buildRows(e, 0, 1)[0];
    expect(pendingDraft(e, warm)).toEqual({ weight: "20", reps: "12", rir: "" });
  });
});

describe("validación de lo escrito", () => {
  it("acepta coma decimal y RIR vacío", () => {
    expect(parseDraft({ weight: "62,5", reps: "8", rir: "" }, false)).toEqual({ reps: 8, weight_kg: 62.5, rir: null, is_warmup: false });
    expect(parseDraft({ weight: "40", reps: "10", rir: "2" }, false)?.rir).toBe(2);
  });
  it("rechaza repeticiones, peso o RIR fuera de rango", () => {
    expect(parseDraft({ weight: "40", reps: "0", rir: "2" }, false)).toBeNull();
    expect(parseDraft({ weight: "40", reps: "", rir: "2" }, false)).toBeNull();
    expect(parseDraft({ weight: "abc", reps: "8", rir: "" }, false)).toBeNull();
    expect(parseDraft({ weight: "-5", reps: "8", rir: "" }, false)).toBeNull();
    expect(parseDraft({ weight: "40", reps: "8", rir: "11" }, false)).toBeNull();
  });
  it("un calentamiento ignora el RIR", () => {
    expect(parseDraft({ weight: "20", reps: "12", rir: "3" }, true)).toEqual({ reps: 12, weight_kg: 20, rir: null, is_warmup: true });
  });
});

describe("restAfterSet", () => {
  it("el calentamiento descansa poco y nunca menos de 30 s", () => {
    expect(restAfterSet(150, { warmup: true })).toBe(60);
    expect(restAfterSet(45, { warmup: true })).toBe(45);
    expect(restAfterSet(20, { warmup: true })).toBe(30);
  });
  it("al fallo (RIR 0) descansa más, con mucho margen (RIR ≥ 3) menos y en lo normal lo prescrito", () => {
    expect(restAfterSet(120, { warmup: false, rir: 0 })).toBe(150);
    expect(restAfterSet(120, { warmup: false, rir: 3 })).toBe(105);
    expect(restAfterSet(120, { warmup: false, rir: 2 })).toBe(120);
    expect(restAfterSet(120, { warmup: false, rir: null })).toBe(120);
    expect(restAfterSet(120, { warmup: false })).toBe(120);
  });
  it("respeta un mínimo de 45 s y un máximo de 5 min", () => {
    expect(restAfterSet(50, { warmup: false, rir: 4 })).toBe(45);
    expect(restAfterSet(290, { warmup: false, rir: 0 })).toBe(300);
  });
});
