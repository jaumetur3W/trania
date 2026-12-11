import { useEffect, useState, type ReactNode } from "react";
import { useSession } from "../session";
import { ExerciseTile, type Illustrated } from "./ExerciseImage";

const caches = new WeakMap<object, Promise<Map<string, Illustrated>>>();

/** Catálogo id → ilustración, pedido una vez por sesión: sirve para dibujar la miniatura en rutinas y sesiones. */
function loadMeta(api: any): Promise<Map<string, Illustrated>> {
  let p = caches.get(api);
  if (!p) {
    p = Promise.resolve()
      .then(() => api.exercisesCatalog(undefined, undefined, 300))
      .then((list: any) => new Map<string, Illustrated>((Array.isArray(list) ? list : []).map((e: any) => [e.id, { repdb_id: e.repdb_id ?? null, image_poses: e.image_poses ?? [] }] as [string, Illustrated])))
      .catch(() => { caches.delete(api); return new Map<string, Illustrated>(); });
    caches.set(api, p);
  }
  return p;
}

/** Miniatura de un ejercicio a partir de su id; si no tiene ilustración, pinta `fallback`. */
export function ExerciseThumb({ id, width = 64, done = false, fallback = null }: { id?: string | null; muscle?: string; width?: number; smooth?: boolean; done?: boolean; fallback?: ReactNode }) {
  // Fuera de una sesión (vistas aisladas, tests) no hay catálogo que pedir: se pinta el `fallback`
  let api: any = null;
  try { api = useSession().api; } catch { api = null; }
  const [meta, setMeta] = useState<Map<string, Illustrated> | null>(null);
  useEffect(() => {
    if (!api) return;
    let on = true;
    void loadMeta(api).then((m) => { if (on) setMeta(m); });
    return () => { on = false; };
  }, [api]);
  return <ExerciseTile ex={id ? meta?.get(id) : undefined} width={width} done={done} fallback={fallback} />;
}
