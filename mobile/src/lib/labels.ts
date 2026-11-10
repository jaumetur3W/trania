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
