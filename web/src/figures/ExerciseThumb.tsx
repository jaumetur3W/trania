import { useEffect, useState, type ReactNode } from "react";
import { http, type Exercise } from "../api";
import { ExerciseFigure } from "./ExerciseFigure";
import { archetypeKey } from "./figures";

interface Meta { slug: string; pattern: string; muscle: string }
let cache: Promise<Map<string, Meta>> | null = null;

/** Catálogo id → (slug, patrón, músculo), pedido una sola vez por sesión: sirve para dibujar el muñeco en rutinas y sesiones. */
function loadMeta(): Promise<Map<string, Meta>> {
  if (!cache) {
    cache = http.get<Exercise[]>("/exercises?limit=300")
      .then((list) => new Map((Array.isArray(list) ? list : []).map((e) => [e.id, { slug: e.slug, pattern: e.movement_pattern, muscle: e.primary_muscle }] as [string, Meta])))
      .catch(() => { cache = null; return new Map<string, Meta>(); });
  }
  return cache;
}
export function useExerciseMeta(): Map<string, Meta> | null {
  const [m, setM] = useState<Map<string, Meta> | null>(null);
  useEffect(() => { let on = true; void loadMeta().then((x) => { if (on) setM(x); }); return () => { on = false; }; }, []);
  return m;
}

/** Muñeco pequeño de un ejercicio a partir de su id (si no hay figura para él, pinta `fallback`). */
export function ExerciseThumb({ id, muscle, fallback = null, size = "md", done = false }: { id: string; muscle?: string; fallback?: ReactNode; size?: "sm" | "md"; done?: boolean }) {
  const meta = useExerciseMeta();
  const m = meta?.get(id);
  if (!m || !archetypeKey(m.slug, m.pattern)) return <>{fallback}</>;
  return (
    <div className={`fig-tile${size === "sm" ? " sm" : ""}${done ? " done" : ""}`}>
      <ExerciseFigure slug={m.slug} pattern={m.pattern} muscle={muscle ?? m.muscle} label="" />
    </div>
  );
}
