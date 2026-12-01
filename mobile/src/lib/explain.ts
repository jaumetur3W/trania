/** Respuestas cortas a las dudas de siempre sobre un ejercicio (los «?» de la rutina y del entrenamiento).
 *  Lógica pura, sin pantallas. Misma en mobile/src/lib/explain.ts (mantener las dos iguales).
 *  Los textos solo afirman lo que TranIA hace de verdad (reglas de engines/trania_engines). */

export type HelpTopic = "why" | "reps" | "rir" | "rest" | "weight";

export interface HelpCtx {
  /** Papel del ejercicio en la sesión: main | secondary | accessory. null/undefined = añadido por la persona (entreno libre). */
  role?: string | null;
  sets: number;
  reps_min: number;
  reps_max: number;
  rest_seconds: number;
  rir_target: number;
  /** Por qué lo eligió el generador (ya sin identificadores internos). */
  justification?: string | null;
  goal?: string | null;
  last?: { on: string; sets: { reps: number; weight_kg: number }[] } | null;
  suggested_weight_kg?: number | null;
  suggestion_note?: string | null;
}

export const HELP_TOPICS: HelpTopic[] = ["why", "reps", "rir", "rest", "weight"];

/** Pregunta completa (título del panel) y etiqueta corta (botón). */
export const HELP_QUESTION: Record<HelpTopic, string> = {
  why: "¿Por qué este ejercicio y por qué ahora?",
  reps: "¿Por qué estas series y repeticiones?",
  rir: "¿Qué es el RIR?",
  rest: "¿Por qué este descanso?",
  weight: "¿Por qué este peso?",
};
export const HELP_SHORT: Record<HelpTopic, string> = {
  why: "Por qué este ejercicio", reps: "Series y repeticiones", rir: "RIR", rest: "Descanso", weight: "Peso",
};

const GOAL: Record<string, string> = {
  hypertrophy: "ganar músculo", strength: "ganar fuerza", fat_loss: "perder grasa", reconditioning: "volver a coger forma", maintenance: "mantenerte",
};

// Igual que `kg()` del resto de la app (42.5 kg, 40 kg)
const fmtKg = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} kg`;
const range = (a: number, b: number) => (a === b ? String(a) : `${a}–${b}`);

/** 90 → «1 min 30 s», 150 → «2 min 30 s», 60 → «1 min», 45 → «45 s». */
export function restLabel(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const m = Math.floor(seconds / 60), s = seconds % 60;
  return s ? `${m} min ${s} s` : `${m} min`;
}

const dateLabel = (iso: string) => {
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00` : iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("es-ES", { day: "numeric", month: "long" });
};

/** Párrafos de la respuesta para un tema. */
export function explain(topic: HelpTopic, c: HelpCtx): string[] {
  switch (topic) {
    case "why": {
      const out: string[] = [];
      const added = /a[ñn]adido t[úu]/i.test(c.justification ?? "");
      if (c.role == null || added) {
        out.push("Lo has añadido tú, así que va donde lo pusiste.");
      } else if (c.role === "main") {
        out.push("Es el ejercicio principal de la sesión: el más exigente, con más carga y más técnica. Va primero porque lo haces con más energía y la técnica fresca; si lo dejaras para el final rendirías menos y arriesgarías más.");
      } else if (c.role === "secondary") {
        out.push("Es un ejercicio complementario: trabaja el mismo grupo muscular, o uno cercano, con menos carga total. Va después del principal para no quitarle energía y para sumar volumen.");
      } else {
        out.push("Es un accesorio: un ejercicio de aislamiento para un músculo concreto. Va al final porque exige poca energía y sirve para completar el volumen semanal.");
      }
      if (c.justification && !added) out.push(`Por qué lo eligió TranIA: ${c.justification}`);
      return out;
    }

    case "reps": {
      const out: string[] = [];
      const goal = c.goal ? GOAL[c.goal] : null;
      out.push(`${c.sets} series de ${range(c.reps_min, c.reps_max)} repeticiones${goal ? `. Tu objetivo es ${goal} y el rango se ajusta a él` : ""}.`);
      if (c.reps_max <= 6) out.push("Es un rango de fuerza: pocas repeticiones con mucha carga. Entrena sobre todo la fuerza máxima.");
      else if (c.reps_max <= 12) out.push("Es el rango clásico para ganar músculo: carga moderada-alta, con suficiente tensión y volumen en cada serie.");
      else out.push("Es un rango alto: cargas más ligeras y más repeticiones. Se usa en ejercicios de aislamiento, en pérdida de grasa o al volver tras un parón, porque castiga menos las articulaciones.");
      out.push("¿Más o menos repeticiones? Cuanto más pesado y exigente es el ejercicio, menos repeticiones lleva; cuanto más sencillo y localizado, más.");
      out.push("¿Y las series? Cada ejercicio suma series al volumen semanal de su músculo, y TranIA reparte ese volumen según tu nivel y el tiempo que tienes. Más no siempre es mejor: si no te recuperas, no progresas. Puedes cambiarlas con el lápiz de la rutina.");
      out.push(`Cuando llegues a ${c.reps_max} con buena técnica, TranIA te propone subir el peso; si durante varias sesiones no llegas a ${c.reps_min}, te propone bajarlo.`);
      return out;
    }

    case "rir": {
      const n = c.rir_target;
      const out = [
        n === 0
          ? "RIR significa repeticiones en reserva: cuántas te sobrarían al acabar la serie. Aquí el objetivo es llegar al fallo (RIR 0): no podrías hacer ni una más."
          : `RIR significa repeticiones en reserva: cuántas te sobrarían al acabar la serie. RIR ${n} = podrías hacer ${n} más con buena técnica.`,
        "Acercarte al fallo da más estímulo pero cansa más; dejar 1–3 repeticiones en reserva da casi el mismo estímulo y se recupera mejor. Si empiezas, o tienes más de 50 años, el margen es mayor.",
        "Anótalo al registrar cada serie: TranIA lo usa para decidir cuándo te conviene subir peso.",
      ];
      return out;
    }

    case "rest": {
      const s = c.rest_seconds;
      const out = [`Descansas ${restLabel(s)} entre series.`];
      if (s >= 150) out.push("Es un ejercicio exigente, con mucha carga: necesita descansos largos para que la serie siguiente salga igual de bien. Con menos descanso rendirías menos y perderías estímulo.");
      else if (s >= 105) out.push("Es un ejercicio compuesto de intensidad media: un par de minutos bastan para recuperar sin enfriarte.");
      else out.push("Es un ejercicio más ligero o de aislamiento (o tu objetivo pide ritmo): con un minuto o minuto y medio recuperas y la sesión no se alarga.");
      out.push("Se calcula con tu objetivo, el tipo de ejercicio y las repeticiones. Al entrenar, si registras una serie al fallo (RIR 0) el temporizador añade 30 s, y si te sobraba margen (RIR 3 o más) quita 15 s. Puedes fijar otro descanso en los ajustes del temporizador.");
      return out;
    }

    case "weight": {
      const out: string[] = [];
      if (c.suggestion_note) {
        out.push(c.suggested_weight_kg ? `${c.suggestion_note} → ${fmtKg(c.suggested_weight_kg)}.` : c.suggestion_note);
      }
      if (c.last && c.last.sets.length) {
        const list = c.last.sets.map((s) => `${fmtKg(s.weight_kg)} × ${s.reps}`).join(", ");
        out.push(`La última vez (${dateLabel(c.last.on)}) hiciste ${list}. La columna «Anterior» te lo recuerda serie a serie: empieza por ahí e intenta igualarlo o mejorarlo, con una repetición más o algo más de peso.`);
      } else if (!c.suggestion_note) {
        out.push("Todavía no tienes historial de este ejercicio. Empieza con un peso con el que te sobren 2 o 3 repeticiones; con tus primeras sesiones TranIA lo ajusta. El peso lo escribes tú en la tabla.");
      }
      out.push("Todo lo que registras (peso, repeticiones y RIR) queda guardado y es lo que TranIA recuerda la próxima vez.");
      return out;
    }
  }
}
