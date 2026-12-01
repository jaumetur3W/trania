import { useEffect, useState } from "react";
import { archetypeKey, figureFrames, pathOf, VIEW, type Shape } from "./figures";

const DUR = "2.6s";
const KT = "0;0.42;0.58;1";
const KS = "0.45 0 0.2 1;0 0 1 1;0.45 0 0.2 1";

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(q.matches);
    const on = () => setReduced(q.matches);
    q.addEventListener?.("change", on);
    return () => q.removeEventListener?.("change", on);
  }, []);
  return reduced;
}

const anim = (attr: string, a: string, b: string) =>
  a === b ? null : <animate attributeName={attr} values={`${a};${b};${b};${a}`} keyTimes={KT} dur={DUR} repeatCount="indefinite" calcMode="spline" keySplines={KS} />;

function Part({ a, b, still }: { a: Shape; b: Shape; still: boolean }) {
  if (a.t === "c" && b.t === "c") {
    return (
      <circle className={`fig-${a.cls.split(" ").join(" fig-")}`} cx={a.c[0]} cy={a.c[1]} r={a.r}>
        {!still && anim("cx", String(a.c[0]), String(b.c[0]))}{!still && anim("cy", String(a.c[1]), String(b.c[1]))}{!still && anim("r", String(a.r), String(b.r))}
      </circle>
    );
  }
  if (a.t === "p" && b.t === "p") {
    const d0 = pathOf(a.pts), d1 = pathOf(b.pts);
    return <path className={`fig-${a.cls.split(" ").join(" fig-")}`} d={d0}>{!still && anim("d", d0, d1)}</path>;
  }
  return null;
}

/** Muñeco animado de un ejercicio (inicio → final). Sin figura disponible no pinta nada. */
export function ExerciseFigure({ slug, pattern, muscle = "", label, className = "" }: { slug?: string | null; pattern?: string | null; muscle?: string; label?: string; className?: string }) {
  const still = usePrefersReducedMotion();
  const key = archetypeKey(slug, pattern);
  const frames = key ? figureFrames(key, muscle) : null;
  if (!frames) return null;
  const [a, b] = frames;
  return (
    <svg className={`fig ${className}`.trim()} viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} role="img" aria-label={label ?? "Cómo se hace el ejercicio"} preserveAspectRatio="xMidYMid meet">
      {a.map((s, i) => <Part key={i} a={s} b={b[i]} still={still} />)}
    </svg>
  );
}
