import { useEffect, useState } from "react";
import { http } from "../api";

/** Descarga una imagen protegida (requiere token) y devuelve una URL local. Se libera al desmontar. */
export function useAuthedImage(path: string | null, version = 0): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!path) { setUrl(null); return; }
    let live = true;
    let objectUrl: string | null = null;
    http.blob(path)
      .then((b) => { if (live) { objectUrl = URL.createObjectURL(b); setUrl(objectUrl); } })
      .catch(() => { if (live) setUrl(null); });
    return () => { live = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [path, version]);
  return url;
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();

export function Avatar({ name, path, size = 36, version = 0 }: { name: string; path?: string | null; size?: number; version?: number }) {
  const src = useAuthedImage(path ?? null, version);
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38 }} role="img" aria-label={`Foto de ${name}`}>
      {src ? <img src={src} alt="" /> : initials(name)}
    </span>
  );
}
