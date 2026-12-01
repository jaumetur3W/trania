import { memo, useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { color, radius } from "../theme/tokens";
import { archetypeKey, figureFrames, pathOf, VIEW, type Pt, type Shape } from "./figures";

const CYCLE_MS = 2600;
const FLIP_MS = 1300;
const FRAME_MS = 90;

/** Posición 0..1 dentro del ciclo inicio → final → inicio, con una pausa en cada extremo y suavizado. */
function cycle(t: number): number {
  const ease = (x: number) => x * x * (3 - 2 * x);
  if (t < 0.42) return ease(t / 0.42);
  if (t < 0.58) return 1;
  return 1 - ease((t - 0.58) / 0.42);
}
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
function blend(a: Shape[], b: Shape[], k: number): Shape[] {
  return a.map((s, i) => {
    const o = b[i];
    if (s.t === "p" && o.t === "p") return { ...s, pts: s.pts.map((p, n) => [lerp(p[0], o.pts[n][0], k), lerp(p[1], o.pts[n][1], k)] as Pt) };
    if (s.t === "c" && o.t === "c") return { ...s, c: [lerp(s.c[0], o.c[0], k), lerp(s.c[1], o.c[1], k)] as Pt, r: lerp(s.r, o.r, k) };
    return s;
  });
}

/** Estilo de cada tipo de forma, en píxeles de pantalla (se escala al viewBox para que el trazo no dependa del tamaño). */
function style(cls: string, k: number, primary: string) {
  const has = (c: string) => cls.split(" ").includes(c);
  const stroke = (c: string, w: number, extra: object = {}) => ({ fill: "none", stroke: c, strokeWidth: w * k, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, ...extra });
  if (has("accent")) return stroke(primary, has("torso") ? 12 : has("dot") || has("wide") ? 11 : 8);
  if (has("body")) return stroke(color["text-primary"], has("torso") ? 11 : 7);
  if (has("far")) return stroke(color["text-secondary"], 6, { opacity: 0.55 });
  if (has("head")) return { fill: color["text-primary"] };
  if (has("gear")) return stroke("rgba(135,147,156,0.55)", has("thin") ? 2.5 : 5);
  if (has("floor")) return stroke(color.border, 2);
  if (has("cable")) return stroke(color.secondary, 1.5, { opacity: 0.85 });
  if (has("ring")) return stroke(color.secondary, has("thin") ? 2 : 3.5);
  return { fill: color.secondary };
}

/**
 * Muñeco de un ejercicio. `smooth` anima el movimiento entero (para pocas figuras en pantalla);
 * por defecto alterna entre las dos poses cada poco, que gasta mucho menos en listas largas.
 * Con «reducir movimiento» activado en el sistema se queda quieto.
 */
function Figure({ slug, pattern, muscle = "", width = 96, smooth = false, primary = color.primary, done = false, label }: {
  slug?: string | null; pattern?: string | null; muscle?: string; width?: number; smooth?: boolean; primary?: string; done?: boolean; label?: string;
}) {
  const key = archetypeKey(slug, pattern);
  const frames = useMemo(() => (key ? figureFrames(key, muscle) : null), [key, muscle]);
  const [phase, setPhase] = useState(0);      // 0..1 (suave) o 0/1 (alterna)
  const [still, setStill] = useState(false);

  useEffect(() => {
    let on = true;
    try { void AccessibilityInfo.isReduceMotionEnabled?.()?.then((v) => { if (on) setStill(Boolean(v)); }); } catch { /* sin API de accesibilidad (tests) */ }
    return () => { on = false; };
  }, []);
  useEffect(() => {
    if (!frames || still) return;
    const t0 = Date.now();
    const id = setInterval(() => (smooth ? setPhase(cycle(((Date.now() - t0) % CYCLE_MS) / CYCLE_MS)) : setPhase((p) => (p === 0 ? 1 : 0))), smooth ? FRAME_MS : FLIP_MS);
    return () => clearInterval(id);
  }, [frames, smooth, still]);

  if (!frames) return null;
  const k = VIEW.w / width;
  const shapes = still ? frames[0] : smooth ? blend(frames[0], frames[1], phase) : frames[phase ? 1 : 0];
  return (
    <View
      accessible={Boolean(label)} accessibilityLabel={label} accessibilityRole={label ? "image" : undefined} importantForAccessibility={label ? "yes" : "no-hide-descendants"}
      style={{ width, height: (width * VIEW.h) / VIEW.w, borderRadius: radius.md, overflow: "hidden", backgroundColor: color["surface-raised"], borderWidth: done ? 2 : 0, borderColor: color.success }}
    >
      <Svg width="100%" height="100%" viewBox={`0 0 ${VIEW.w} ${VIEW.h}`}>
        {shapes.map((s, i) => (s.t === "p"
          ? <Path key={i} d={pathOf(s.pts)} {...style(s.cls, k, primary)} />
          : <Circle key={i} cx={s.c[0]} cy={s.c[1]} r={s.r} {...style(s.cls, k, primary)} />))}
      </Svg>
    </View>
  );
}
export const ExerciseFigure = memo(Figure);
