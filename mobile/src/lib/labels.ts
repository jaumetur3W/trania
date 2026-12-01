export const MUSCLE: Record<string, string> = { chest: "Pecho", lats: "Dorsales", upper_back: "Espalda alta", shoulders: "Hombros", rear_delts: "Deltoides posterior", biceps: "Bíceps", triceps: "Tríceps", quads: "Cuádriceps", hamstrings: "Isquiotibiales", glutes: "Glúteos", calves: "Gemelos", abs: "Abdominales" };
export const EQUIPMENT: Record<string, string> = { barbell: "Barra", dumbbell: "Mancuernas", machine: "Máquina", cable: "Polea", bench: "Banco", rack: "Rack", bodyweight: "Peso corporal" };
export const JOINTS: Record<string, string> = { knee: "Rodilla", shoulder: "Hombro", lower_back: "Zona lumbar", elbow: "Codo", wrist: "Muñeca", hip: "Cadera", neck: "Cuello" };
export const GOALS: Record<string, string> = { hypertrophy: "Hipertrofia", strength: "Fuerza", fat_loss: "Pérdida de grasa", reconditioning: "Reacondicionamiento", maintenance: "Mantenimiento" };
export const LEVELS: Record<string, string> = { beginner: "Principiante", intermediate: "Intermedio", advanced: "Avanzado" };
export const ROLE: Record<string, string> = { main: "Principal", secondary: "Complementario", accessory: "Accesorio" };
export const CATEGORY: Record<string, string> = { access: "Acceso", classes: "Clases", addon: "Complemento" };
export const RECOVERY_BAND: Record<string, { label: string; tone: "success" | "warning" | "danger" }> = {
  good: { label: "Buena recuperación", tone: "success" },
  moderate: { label: "Recuperación moderada", tone: "warning" },
  low: { label: "Recuperación baja", tone: "danger" },
};

/** Músculos tal y como se MUESTRAN: incluye la zona lumbar, que solo cuenta como músculo secundario (no se elige como principal). */
export const MUSCLE_LABEL: Record<string, string> = { ...MUSCLE, lower_back: "Zona lumbar" };
export const PATTERN: Record<string, string> = {
  custom: "Sin clasificar",
  horizontal_push: "Empuje horizontal", vertical_push: "Empuje vertical", horizontal_pull: "Tirón horizontal", vertical_pull: "Tirón vertical",
  squat: "Sentadilla", hinge: "Bisagra de cadera", lunge: "Zancada", fly: "Aperturas", elbow_flexion: "Flexión de codo",
  elbow_extension: "Extensión de codo", knee_extension: "Extensión de rodilla", knee_flexion: "Flexión de rodilla",
  hip_extension: "Extensión de cadera", plantar_flexion: "Elevación de talones", shoulder_abduction: "Elevación lateral",
  shoulder_extension: "Extensión de hombro", shoulder_horizontal_abduction: "Abducción horizontal de hombro",
  trunk_flexion: "Flexión de tronco", trunk_stability: "Estabilidad del tronco",
};
/** Último recurso para un identificador sin etiqueta: nunca se enseña «lower_back» tal cual. */
export const humanize = (key: string): string => key.replace(/[_-]+/g, " ");
export const label = (map: Record<string, string>, key: string | null | undefined): string => (key == null ? "" : map[key] ?? humanize(key));
