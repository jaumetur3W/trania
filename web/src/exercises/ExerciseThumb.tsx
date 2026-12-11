import { useEffect, useState, type ReactNode } from "react";
import { http, type Exercise } from "../api";
import { ExerciseTile, type Illustrated } from "./ExerciseImage";

let cache: Promise<Map<string, Illustrated>> | null = null;

/** Catálogo id → ilustración, pedido una sola vez por sesión: sirve para dibujar la miniatura en rutinas y sesiones. */
function loadMeta(): Promise<Map<string, Illustrated>> {
  if (!cache) {
    cache = http.get<Exercise[]>("/exercises?limit=300")
      .then((list) => new Map((Array.isArray(list) ? list : []).map((e) => [e.id, { repdb_id: e.repdb_id ?? null, image_poses: e.image_poses ?? [] }] as [string, Illustrated])))
      .catch(() => { cache = null; return new Map<string, Illustrated>(); });
  }
  return cache;
}
export function useExerciseMeta(): Map<string, Illustrated> | null {
  const [m, setM] = useState<Map<string, Illustrated> | null>(null);
  useEffect(() => { let on = true; void loadMeta().then((x) => { if (on) setM(x); }); return () => { on = false; }; }, []);
  return m;
}

/** Miniatura de un ejercicio a partir de su id (si no tiene ilustración, pinta `fallback`). */
export function ExerciseThumb({ id, fallback = null, size = "md", done = false }: { id: string; muscle?: string; fallback?: ReactNode; size?: "sm" | "md"; done?: boolean }) {
  const meta = useExerciseMeta();
  return <ExerciseTile ex={meta?.get(id)} size={size} done={done} fallback={fallback} />;
}
