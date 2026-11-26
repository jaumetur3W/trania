import { pickBadge, pickHomeSession, reassignWeekday, whenLabel, type DoneWorkout } from "../lib/schedule";

// Rutina de 3 días enlazada a lunes, miércoles y viernes
const S = (name: string, day_index: number, weekday: number | null) => ({ name, day_index, weekday });
const LMV = [S("A", 1, 0), S("B", 2, 2), S("C", 3, 4)];
const done = (session_name: string, y: number, m: number, d: number, status = "completed"): DoneWorkout => {
  const at = new Date(y, m, d, 9, 0).toISOString();
  return { status, session_name, started_at: at, finished_at: at };
};
// 25-nov-2026 es miércoles
const at = (day: number, hour = 10) => new Date(2026, 10, day, hour, 0);

describe("Inicio: sesión de hoy / siguiente (con días enlazados)", () => {
  it("si hoy toca y no ha entrenado: «hoy»", () => {
    const p = pickHomeSession(LMV, [], at(25))!;
    expect(p).toMatchObject({ mode: "today", daysAway: 0, restDay: false });
    expect(p.session.name).toBe("B");
  });

  it("si hoy ya ha registrado una sesión: «siguiente» (la próxima programada)", () => {
    const p = pickHomeSession(LMV, [done("B", 2026, 10, 25)], at(25))!;
    expect(p).toMatchObject({ mode: "next", trainedToday: true, daysAway: 2, restDay: false });
    expect(p.session.name).toBe("C");
  });

  it("un entrenamiento libre de hoy también cuenta como entrenado", () => {
    const p = pickHomeSession(LMV, [done("Entrenamiento libre", 2026, 10, 25)], at(25))!;
    expect(p.mode).toBe("next");
    expect(p.session.name).toBe("C");
  });

  it("una sesión sin terminar (abandonada o en curso) no cuenta como entrenada", () => {
    expect(pickHomeSession(LMV, [done("B", 2026, 10, 25, "abandoned")], at(25))!.mode).toBe("today");
  });

  it("en un día sin sesión (martes): «siguiente» = miércoles, marcado como descanso", () => {
    const p = pickHomeSession(LMV, [], at(24))!;
    expect(p).toMatchObject({ mode: "next", restDay: true, daysAway: 1 });
    expect(p.session.name).toBe("B");
  });

  it("después del último día de la semana la siguiente es la del lunes", () => {
    const p = pickHomeSession(LMV, [done("C", 2026, 10, 27)], at(27))!;   // viernes, ya entrenado
    expect(p.session.name).toBe("A");
    expect(p.daysAway).toBe(3);
  });

  it("con un solo día programado y ya entrenado hoy, la siguiente es dentro de una semana", () => {
    const p = pickHomeSession([S("A", 1, 2)], [done("A", 2026, 10, 25)], at(25))!;
    expect(p).toMatchObject({ mode: "next", daysAway: 7 });
  });

  it("el entrenamiento de ayer no cuenta como hoy", () => {
    expect(pickHomeSession(LMV, [done("A", 2026, 10, 24)], at(25))!.mode).toBe("today");
  });

  it("sin rutina no hay sesión", () => {
    expect(pickHomeSession([], [], at(25))).toBeNull();
  });
});

describe("Inicio: rutinas sin días enlazados (rotación por orden)", () => {
  const ABC = [S("A", 1, null), S("B", 2, null), S("C", 3, null)];

  it("sin historial empieza por la primera", () => {
    const p = pickHomeSession(ABC, [], at(25))!;
    expect(p).toMatchObject({ mode: "today", daysAway: null });
    expect(p.session.name).toBe("A");
  });

  it("avanza tras la última completada", () => {
    expect(pickHomeSession(ABC, [done("B", 2026, 10, 24)], at(25))!.session.name).toBe("C");
  });

  it("si hoy ya ha entrenado la B, «siguiente» es la C", () => {
    const p = pickHomeSession(ABC, [done("B", 2026, 10, 25)], at(25))!;
    expect(p.mode).toBe("next");
    expect(p.session.name).toBe("C");
  });

  it("tras la última vuelve a la primera", () => {
    expect(pickHomeSession(ABC, [done("C", 2026, 10, 24)], at(25))!.session.name).toBe("A");
  });
});

describe("whenLabel", () => {
  it("etiqueta hoy, mañana o el día de la semana", () => {
    expect(whenLabel(0, 2)).toBe("Hoy");
    expect(whenLabel(1, 3)).toBe("Mañana");
    expect(whenLabel(2, 4)).toBe("El viernes");
    expect(whenLabel(null, null)).toBe("");
  });
});

describe("reassignWeekday", () => {
  const sessions = [{ id: "a", weekday: 0 }, { id: "b", weekday: 2 }, { id: "c", weekday: null }];

  it("pone el día pedido", () => {
    expect(reassignWeekday(sessions, "c", 4)).toEqual([{ id: "a", weekday: 0 }, { id: "b", weekday: 2 }, { id: "c", weekday: 4 }]);
  });

  it("si el día lo tenía otra sesión, se intercambian", () => {
    expect(reassignWeekday(sessions, "a", 2)).toEqual([{ id: "a", weekday: 2 }, { id: "b", weekday: 0 }, { id: "c", weekday: null }]);
  });

  it("al ocupar un día con una sesión sin día, la otra se queda sin día", () => {
    expect(reassignWeekday(sessions, "c", 2)).toEqual([{ id: "a", weekday: 0 }, { id: "b", weekday: null }, { id: "c", weekday: 2 }]);
  });

  it("permite quitar el día fijo", () => {
    expect(reassignWeekday(sessions, "a", null)).toEqual([{ id: "a", weekday: null }, { id: "b", weekday: 2 }, { id: "c", weekday: null }]);
  });
});

describe("pickBadge", () => {
  const p = (daysAway: number | null, weekday: number | null) => ({ mode: "next" as const, session: S("X", 1, weekday), daysAway, restDay: false, trainedToday: true });
  it("describe cuándo toca", () => {
    expect(pickBadge(p(0, 2))).toBe("Hoy · Miércoles");
    expect(pickBadge(p(1, 3))).toBe("Mañana · Jueves");
    expect(pickBadge(p(2, 4))).toBe("El viernes");
    expect(pickBadge(p(7, 2))).toBe("El próximo miércoles");
    expect(pickBadge(p(null, null))).toBe("");
  });
});
