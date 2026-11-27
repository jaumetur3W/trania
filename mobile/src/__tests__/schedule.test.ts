import { pickBadge, pickHomeSession, whenLabel, type DoneWorkout } from "../lib/schedule";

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

describe("sin días de la semana enlazados (rutinas anteriores): rota por orden con la última sesión completada", () => {
  // las sesiones llegan desordenadas y con nombres repetidos, como «Cuerpo completo A» en dos días
  const S2 = (n: number) => ({ id: `s${n}`, day_index: n, name: n === 3 ? "Cuerpo A" : `Día ${n}`, weekday: null });
  const sessions = [S2(3), S2(1), S2(2)];
  const NOW = new Date(2026, 10, 24, 18, 0);
  const done = (session_id: string | null, finished: Date | null, status = "completed", session_name = "x") =>
    ({ status, session_id, session_name, started_at: finished ? finished.toISOString() : "", finished_at: finished ? finished.toISOString() : null });
  const pick = (h: ReturnType<typeof done>[]) => pickHomeSession(sessions, h, NOW);

  it("sin entrenos previos toca la primera (aunque lleguen desordenadas)", () => {
    expect(pick([])).toMatchObject({ session: { id: "s1" }, mode: "today", trainedToday: false });
  });
  it("tras completar la 1 (ayer) toca la 2; si ya entrenó hoy, la 2 sale como «siguiente»", () => {
    expect(pick([done("s1", new Date(2026, 10, 23, 19))])).toMatchObject({ session: { id: "s2" }, mode: "today" });
    expect(pick([done("s1", new Date(2026, 10, 24, 9))])).toMatchObject({ session: { id: "s2" }, mode: "next", trainedToday: true });
  });
  it("tras la última vuelve a la primera (ciclo) y usa la más reciente, no la de mayor número", () => {
    expect(pick([done("s3", new Date(2026, 10, 22, 9))])?.session.id).toBe("s1");
    expect(pick([done("s3", new Date(2026, 10, 20, 9)), done("s1", new Date(2026, 10, 22, 9))])?.session.id).toBe("s2");
  });
  it("abandonados o en curso no cuentan; un entreno libre cuenta para «hoy» pero no mueve el ciclo", () => {
    const h = [done("s1", null, "in_progress"), done("s2", new Date(2026, 10, 22, 9), "abandoned"), done(null, new Date(2026, 10, 24, 8), "completed", "Entrenamiento libre")];
    expect(pick(h)).toMatchObject({ session: { id: "s1" }, mode: "next", trainedToday: true });
  });
  it("entrenos de un plan anterior no mueven el ciclo del actual", () => {
    expect(pick([done("otro-plan", new Date(2026, 10, 23, 9))])?.session.id).toBe("s1");
  });
});
