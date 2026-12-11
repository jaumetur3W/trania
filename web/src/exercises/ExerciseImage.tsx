import { API_URL, type Exercise } from "../api";

/** Lo que hace falta de un ejercicio para pintar su ilustración. */
export type Illustrated = Pick<Exercise, "repdb_id" | "image_poses">;
type Ready = { repdb_id: string; image_poses: string[] };

/** URL de una ilustración (RepDB), servida por nuestro propio backend: la app no depende de ningún servicio externo. */
export const exerciseImageUrl = (id: string, pose: string, thumb = false) => `${API_URL}/exercise-media/${id}-${pose}${thumb ? "-t" : ""}.webp`;

export const hasIllustration = (e?: Partial<Illustrated> | null): e is Ready => !!e?.repdb_id && !!e.image_poses?.length;

/** Pose que mejor enseña el gesto en una miniatura: la final, o la única que haya. */
const thumbPose = (poses: string[]) => (poses.includes("peak") ? "peak" : poses[0]);

const POSE_LABEL: Record<string, string> = { start: "posición inicial", peak: "posición final", main: "posición" };

/** Miniatura cuadrada de un ejercicio para listas y rutinas. Sin ilustración (ejercicio propio) pinta `fallback`. */
export function ExerciseTile({ ex, size = "md", done = false, fallback = null }: { ex?: Partial<Illustrated> | null; size?: "sm" | "md"; done?: boolean; fallback?: React.ReactNode }) {
  if (!hasIllustration(ex)) return <>{fallback}</>;
  return (
    <div className={`ex-tile${size === "sm" ? " sm" : ""}${done ? " done" : ""}`}>
      <img src={exerciseImageUrl(ex.repdb_id, thumbPose(ex.image_poses), true)} alt="" width={160} height={160} loading="lazy" decoding="async" />
    </div>
  );
}

/** Ilustración grande del ejercicio: inicio y final lado a lado (o la pose única). */
export function ExerciseIllustration({ ex, name }: { ex: Partial<Illustrated>; name: string }) {
  if (!hasIllustration(ex)) return null;
  return (
    <div className="ex-pair">
      {ex.image_poses.map((pose) => (
        <figure key={pose}>
          <img src={exerciseImageUrl(ex.repdb_id, pose)} alt={`${name}: ${POSE_LABEL[pose] ?? pose}`} width={512} height={512} loading="lazy" decoding="async" />
          {ex.image_poses.length > 1 && <figcaption>{pose === "start" ? "Inicio" : "Final"}</figcaption>}
        </figure>
      ))}
    </div>
  );
}
