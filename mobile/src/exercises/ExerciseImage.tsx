import { useState, type ReactNode } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { API_URL } from "../config";
import { color, radius, space } from "../theme/tokens";
import { fontFamily } from "../theme/typography";

/** Lo que hace falta de un ejercicio para pintar su ilustración (RepDB). */
export interface Illustrated { repdb_id?: string | null; image_poses?: string[] }
type Ready = { repdb_id: string; image_poses: string[] };

/** URL de una ilustración, servida por nuestro propio backend: la app no depende de ningún servicio externo. */
export const exerciseImageUrl = (id: string, pose: string, thumb = false) => `${API_URL}/exercise-media/${id}-${pose}${thumb ? "-t" : ""}.webp`;
export const hasIllustration = (e?: Illustrated | null): e is Ready => !!e?.repdb_id && !!e.image_poses?.length;
/** Pose que mejor enseña el gesto en una miniatura: la final, o la única que haya. */
const thumbPose = (poses: string[]) => (poses.includes("peak") ? "peak" : poses[0]);

/** Miniatura cuadrada de un ejercicio para listas y rutinas. Sin ilustración (ejercicio propio) pinta `fallback`. */
export function ExerciseTile({ ex, width = 64, done = false, fallback = null }: { ex?: Illustrated | null; width?: number; done?: boolean; fallback?: ReactNode }) {
  if (!hasIllustration(ex)) return <>{fallback}</>;
  return (
    <View style={{ width, height: width, borderRadius: radius.md, overflow: "hidden", backgroundColor: "#fff", borderWidth: done ? 2 : 0, borderColor: color.success }}>
      <Image source={{ uri: exerciseImageUrl(ex.repdb_id, thumbPose(ex.image_poses), true) }} style={{ width: "100%", height: "100%" }} resizeMode="cover" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
    </View>
  );
}

/** Pasos y consejos en español de un ejercicio, plegados bajo un botón «Cómo se hace». */
export function ExerciseSteps({ instructions = [], tips = [] }: { instructions?: string[]; tips?: string[] }) {
  const [open, setOpen] = useState(false);
  if (instructions.length === 0 && tips.length === 0) return null;
  const line = { color: color["text-secondary"], fontFamily: fontFamily.body, fontSize: 13, lineHeight: 19 } as const;
  return (
    <View style={{ marginTop: space[2], gap: 4 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} hitSlop={8}>
        <Text style={{ color: color.primary, fontFamily: fontFamily.bodyBold, fontSize: 13 }}>{open ? "Ocultar pasos" : "Cómo se hace"}</Text>
      </Pressable>
      {open ? (
        <>
          {instructions.map((t, i) => <Text key={`i${i}`} style={line}>{i + 1}. {t}</Text>)}
          {tips.length > 0 ? <Text style={{ ...line, fontFamily: fontFamily.bodyBold, marginTop: 4 }}>Consejos</Text> : null}
          {tips.map((t, i) => <Text key={`t${i}`} style={line}>• {t}</Text>)}
        </>
      ) : null}
    </View>
  );
}
