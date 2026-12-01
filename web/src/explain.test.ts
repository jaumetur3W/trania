import { describe, expect, it } from "vitest";
import { HELP_QUESTION, HELP_SHORT, HELP_TOPICS, explain, restLabel, type HelpCtx } from "./explain";

const base: HelpCtx = { role: "main", sets: 4, reps_min: 6, reps_max: 10, rest_seconds: 150, rir_target: 2, justification: "Ejercicio principal de pecho; patrón empuje horizontal, nivel 2 compatible con intermedio." };
const text = (t: Parameters<typeof explain>[0], c: Partial<HelpCtx> = {}) => explain(t, { ...base, ...c }).join(" ");

describe("ayuda de cada ejercicio", () => {
  it("todos los temas tienen pregunta, etiqueta y respuesta, y nunca enseñan identificadores internos", () => {
    for (const t of HELP_TOPICS) {
      expect(HELP_QUESTION[t].startsWith("¿") && HELP_QUESTION[t].endsWith("?")).toBe(true);
      expect(HELP_SHORT[t]).toBeTruthy();
      const out = explain(t, base);
      expect(out.length).toBeGreaterThan(0);
      expect(out.join(" ")).not.toMatch(/\b[a-z]+_[a-z]+\b/);          // horizontal_push, lower_back…
    }
  });

  it("tiempo de descanso legible", () => {
    expect([45, 60, 90, 150, 180, 210].map(restLabel)).toEqual(["45 s", "1 min", "1 min 30 s", "2 min 30 s", "3 min", "3 min 30 s"]);
  });

  it("descanso: largo en lo exigente, corto en lo ligero, y explica el ajuste del temporizador", () => {
    expect(text("rest", { rest_seconds: 180 })).toMatch(/3 min.*exigente/);
    expect(text("rest", { rest_seconds: 120 })).toMatch(/intensidad media/);
    expect(text("rest", { rest_seconds: 60 })).toMatch(/ligero o de aislamiento/);
    expect(text("rest")).toMatch(/RIR 0.*añade 30 s.*RIR 3 o más\) quita 15 s/);
  });

  it("repeticiones: fuerza, hipertrofia o rango alto según el tope; explica más/menos reps, series y cuándo subir", () => {
    expect(text("reps", { reps_min: 3, reps_max: 5 })).toMatch(/rango de fuerza/);
    expect(text("reps")).toMatch(/rango clásico para ganar músculo/);
    expect(text("reps", { reps_min: 12, reps_max: 15 })).toMatch(/rango alto/);
    const t = text("reps");
    expect(t).toMatch(/4 series de 6–10/);
    expect(t).toMatch(/Más o menos repeticiones/);
    expect(t).toMatch(/Cuando llegues a 10.*subir el peso.*no llegas a 6.*bajarlo/);
    expect(text("reps", { reps_min: 8, reps_max: 8 })).toMatch(/series de 8 repeticiones/);
  });

  it("el objetivo de la persona se menciona solo si se conoce", () => {
    expect(text("reps", { goal: "strength" })).toMatch(/Tu objetivo es ganar fuerza/);
    expect(text("reps")).not.toMatch(/Tu objetivo es/);
    expect(text("reps", { goal: "algo_raro" })).not.toMatch(/Tu objetivo es/);
  });

  it("RIR: explica el valor concreto y el caso del fallo", () => {
    expect(text("rir", { rir_target: 2 })).toMatch(/RIR 2 = podrías hacer 2 más/);
    expect(text("rir", { rir_target: 0 })).toMatch(/fallo \(RIR 0\)/);
    expect(text("rir")).toMatch(/más de 50 años/);
  });

  it("por qué este ejercicio: principal primero, complementario, accesorio, y añadido a mano", () => {
    expect(text("why")).toMatch(/principal de la sesión.*Va primero/);
    expect(text("why")).toMatch(/Por qué lo eligió TranIA: Ejercicio principal de pecho/);
    expect(text("why", { role: "secondary", justification: null })).toMatch(/complementario/);
    expect(text("why", { role: "accessory", justification: null })).toMatch(/accesorio.*Va al final/);
    expect(text("why", { role: null })).toMatch(/Lo has añadido tú/);
    expect(text("why", { role: "accessory", justification: "Ejercicio que has añadido tú." })).toMatch(/Lo has añadido tú/);
    expect(text("why", { role: "accessory", justification: "Ejercicio que has añadido tú." })).not.toMatch(/Va al final/);
  });

  it("peso: recuerda la última vez serie a serie, usa la sugerencia aceptada y explica qué hacer sin historial", () => {
    const last = { on: "2026-11-26", sets: [{ reps: 10, weight_kg: 42.5 }, { reps: 9, weight_kg: 42.5 }, { reps: 8, weight_kg: 40 }] };
    const t = text("weight", { last });
    expect(t).toMatch(/La última vez \(26 de noviembre\) hiciste 42.5 kg × 10, 42.5 kg × 9, 40 kg × 8/);
    expect(t).toMatch(/«Anterior»/);
    expect(text("weight", { suggestion_note: "Recomendación aceptada: sube a 45 kg", suggested_weight_kg: 45, last })).toMatch(/Recomendación aceptada: sube a 45 kg → 45 kg\./);
    expect(text("weight", { last: null })).toMatch(/Todavía no tienes historial.*2 o 3 repeticiones/);
    expect(text("weight", { last: null })).toMatch(/queda guardado/);
  });
});
