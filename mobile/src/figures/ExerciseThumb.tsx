import { useEffect, useState, type ReactNode } from "react";
import { useSession } from "../session";
import { useBrand } from "../brand";
import { ExerciseFigure } from "./ExerciseFigure";
import { archetypeKey } from "./figures";

interface Meta { slug: string; pattern: string; muscle: string }
const caches = new WeakMap<object, Promise<Map<string, Meta>>>();

/** Catálogo id → (slug, patrón, músculo), pedido una vez por sesión: sirve para dibujar el muñeco en rutinas y sesiones. */
function loadMeta(api: any): Promise<Map<string, Meta>> {
  let p = caches.get(api);
  if (!p) {
    p = Promise.resolve()
      .then(() => api.exercisesCatalog(undefined, undefined, 300))
      .then((list: any) => new Map<string, Meta>((Array.isArray(list) ? list : []).map((e: any) => [e.id, { slug: e.slug ?? "", pattern: e.movement_pattern ?? "", muscle: e.primary_muscle ?? "" }] as [string, Meta])))
      .catch(() => { caches.delete(api); return new Map<string, Meta>(); });
    caches.set(api, p);
  }
  return p;
}

/** Muñeco pequeño de un ejercicio a partir de su id; si no hay figura para él, pinta `fallback`. */
export function ExerciseThumb({ id, muscle, width = 64, smooth = false, done = false, fallback = null }: { id?: string | null; muscle?: string; width?: number; smooth?: boolean; done?: boolean; fallback?: ReactNode }) {
  // Fuera de una sesión (vistas aisladas, tests) no hay catálogo que pedir: se pinta el `fallback`
  let api: any = null;
  try { api = useSession().api; } catch { api = null; }
  const { colors } = useBrand();
  const [meta, setMeta] = useState<Map<string, Meta> | null>(null);
  useEffect(() => {
    if (!api) return;
    let on = true;
    void loadMeta(api).then((m) => { if (on) setMeta(m); });
    return () => { on = false; };
  }, [api]);
  const m = id ? meta?.get(id) : undefined;
  if (!m || !archetypeKey(m.slug, m.pattern)) return <>{fallback}</>;
  return <ExerciseFigure slug={m.slug} pattern={m.pattern} muscle={muscle ?? m.muscle} width={width} smooth={smooth} done={done} primary={colors.primary} />;
}
