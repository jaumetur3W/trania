import { useEffect, useRef, useState } from "react";
import { http } from "../api";
import { Alert, Button } from ".";
import { Avatar } from "./Avatar";
import { downscaleImage } from "./imageResize";

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

/** Valida en cliente (el servidor vuelve a validar el contenido real). */
export function validatePhoto(file: { type: string; size: number }): string | null {
  if (!TYPES.includes(file.type)) return "Usa una imagen JPEG, PNG o WebP.";
  if (file.size > MAX_PHOTO_BYTES) return "La foto supera el máximo de 2 MB.";
  return null;
}

/** Subida/eliminación de foto con vista previa. `path` es el recurso (p. ej. /me/photo o /members/{id}/photo). */
export function PhotoUploader({ path, name, hasPhoto, onChanged }: { path: string; name: string; hasPhoto: boolean; onChanged: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const pick = async (original: File | undefined) => {
    setError(null);
    if (!original) return;
    if (!TYPES.includes(original.type)) { setError("Usa una imagen JPEG, PNG o WebP."); return; }
    setBusy(true);
    const f = await downscaleImage(original);   // las fotos de galería pesan varios MB: se reducen antes de subir
    setBusy(false);
    const problem = validatePhoto(f);
    if (problem) { setError(problem); return; }
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };
  const save = async () => {
    if (!file) return;
    setBusy(true); setError(null);
    try { await http.upload(path, file); setFile(null); setPreview(null); setVersion((v) => v + 1); onChanged(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true); setError(null);
    try { await http.del(path); setVersion((v) => v + 1); onChanged(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="stack" style={{ gap: "var(--space-3)" }}>
      <div className="row">
        {preview ? <span className="avatar" style={{ width: 88, height: 88 }}><img src={preview} alt="Vista previa de la nueva foto" /></span>
          : <Avatar name={name} path={hasPhoto ? path : null} size={88} version={version} />}
        <div className="stack" style={{ gap: "var(--space-2)" }}>
          <input ref={input} type="file" accept={TYPES.join(",")} className="sr-only" aria-label="Elegir foto" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
          <Button variant="secondary" size="sm" icon="plus" disabled={busy} onClick={() => input.current?.click()}>{hasPhoto || preview ? "Cambiar foto" : "Subir foto"}</Button>
          {file && <Button size="sm" disabled={busy} onClick={save}>{busy ? "Subiendo…" : "Guardar foto"}</Button>}
          {hasPhoto && !file && <Button variant="ghost" size="sm" icon="trash" disabled={busy} onClick={remove}>Quitar foto</Button>}
        </div>
      </div>
      <p className="muted" style={{ fontSize: ".8rem" }}>JPEG, PNG o WebP, de cualquier tamaño (se reducen al elegirlas). Se recorta a 512 px y se eliminan los metadatos (ubicación incluida).</p>
      {error && <Alert tone="danger">{error}</Alert>}
    </div>
  );
}
