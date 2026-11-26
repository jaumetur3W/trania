import { describe, expect, it } from "vitest";
import { MAX_EXERCISES, addLine, buildEditBody, linesFrom, moveLine, removeLine, validateLines, type SessionLike } from "./planEdit";

const session: SessionLike = {
  id: "s1", weekday: 0, name: "Cuerpo A",
  exercises: [
    { id: "w1", exercise_id: "e1", exercise_name: "Press de banca", role: "main", sets: 4, reps_min: 6, reps_max: 8 },
    { id: "w2", exercise_id: "e2", exercise_name: "Remo", role: "secondary", sets: 3, reps_min: 8, reps_max: 10 },
  ],
};

describe("edición de sesión", () => {
  it("parte de los ejercicios de la sesión, con los números como texto", () => {
    const lines = linesFrom(session);
    expect(lines.map((l) => [l.id, l.name, l.sets, l.reps_min, l.reps_max])).toEqual([["w1", "Press de banca", "4", "6", "8"], ["w2", "Remo", "3", "8", "10"]]);
  });

  it("añade un ejercicio del catálogo con 3 series y su rango, sin repetirlo", () => {
    const lines = addLine(linesFrom(session), { id: "e3", name: "Curl", reps_min: 10, reps_max: 15 });
    expect(lines).toHaveLength(3);
    expect(lines[2]).toMatchObject({ exercise_id: "e3", sets: "3", reps_min: "10", reps_max: "15" });
    expect(lines[2].id).toBeUndefined();
    expect(addLine(lines, { id: "e3", name: "Curl", reps_min: 10, reps_max: 15 })).toHaveLength(3);   // ya está
    expect(addLine(linesFrom(session), { id: "e1", name: "Press de banca", reps_min: 6, reps_max: 8 })).toHaveLength(2);   // ya estaba
  });

  it("respeta el máximo de ejercicios por sesión", () => {
    let lines = linesFrom(session);
    for (let i = 0; i < 30; i++) lines = addLine(lines, { id: `x${i}`, name: `E${i}`, reps_min: 8, reps_max: 12 });
    expect(lines).toHaveLength(MAX_EXERCISES);
  });

  it("quita y reordena sin salirse de los límites", () => {
    const lines = linesFrom(session);
    expect(removeLine(lines, "w1").map((l) => l.id)).toEqual(["w2"]);
    expect(moveLine(lines, "w2", -1).map((l) => l.id)).toEqual(["w2", "w1"]);
    expect(moveLine(lines, "w1", -1)).toBe(lines);
    expect(moveLine(lines, "w2", 1)).toBe(lines);
  });

  it("valida series, repeticiones y que quede algún ejercicio", () => {
    const ok = linesFrom(session);
    expect(validateLines(ok)).toBeNull();
    expect(validateLines([])).toMatch(/al menos un ejercicio/);
    expect(validateLines([{ ...ok[0], sets: "" }])).toMatch(/series de «Press de banca»/);
    expect(validateLines([{ ...ok[0], sets: "11" }])).toMatch(/series/);
    expect(validateLines([{ ...ok[0], sets: "2,5" }])).toMatch(/series/);
    expect(validateLines([{ ...ok[0], reps_min: "0" }])).toMatch(/repeticiones/);
    expect(validateLines([{ ...ok[0], reps_min: "12", reps_max: "8" }])).toMatch(/mínimas no pueden superar/);
  });

  it("construye el cuerpo: los existentes por id, los nuevos por exercise_id, y el día solo si se toca", () => {
    const lines = addLine(linesFrom(session), { id: "e3", name: "Curl", reps_min: 10, reps_max: 15 });
    expect(buildEditBody(lines)).toEqual({ exercises: [
      { id: "w1", sets: 4, reps_min: 6, reps_max: 8 }, { id: "w2", sets: 3, reps_min: 8, reps_max: 10 },
      { exercise_id: "e3", sets: 3, reps_min: 10, reps_max: 15 },
    ] });
    expect(buildEditBody(lines, null)).toMatchObject({ weekday: null });
    expect(buildEditBody(lines, 2)).toMatchObject({ weekday: 2 });
  });
});
