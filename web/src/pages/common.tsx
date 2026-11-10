import { useState, type FormEvent, type ReactNode } from "react";
import { Alert, Button } from "../ui";

/** Ejecuta una acción mostrando error de API en pantalla. */
export function useAction() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<unknown>): Promise<boolean> {
    setBusy(true); setError(null);
    try { await fn(); return true; }
    catch (e) { setError((e as Error).message); return false; }
    finally { setBusy(false); }
  }
  return { error, busy, run, clear: () => setError(null) };
}

export function FormBody({ onSubmit, busy, error, submitLabel = "Guardar", children }: {
  onSubmit: () => void; busy: boolean; error: string | null; submitLabel?: string; children: ReactNode;
}) {
  return (
    <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(); }}>
      {children}
      {error && <Alert tone="danger">{error}</Alert>}
      <Button type="submit" disabled={busy}>{busy ? "Guardando…" : submitLabel}</Button>
    </form>
  );
}

export const PageHead = ({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) => (
  <div className="page-head"><div><h1>{title}</h1>{subtitle && <p className="muted">{subtitle}</p>}</div>{action}</div>
);

export function Loading({ error, loading }: { error: string | null; loading: boolean }) {
  if (error) return <Alert tone="danger">{error}</Alert>;
  return loading ? <p className="muted" role="status">Cargando…</p> : null;
}

export const dateFmt = (iso: string) => new Date(iso).toLocaleDateString("es-ES");
export const dateTimeFmt = (iso: string) => new Date(iso).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" });
export const monthLabel = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("es-ES", { month: "short" });
