import { useState, type FormEvent, type ReactNode } from "react";
import type { Plan } from "../api";
import { Alert, Button } from "../ui";

type PackPrice = Pick<Plan, "id" | "category" | "currency" | "price_cents" | "duration_days">;

export function packSavings(plan: PackPrice, plans: PackPrice[]) {
  if (plan.duration_days <= 30 || plan.duration_days % 30 !== 0) return null;
  const monthly = plans.find((candidate) =>
    candidate.id !== plan.id && candidate.price_cents > 0
    && candidate.category === plan.category && candidate.currency === plan.currency
    && candidate.duration_days === 30,
  );
  if (!monthly) return null;
  const months = plan.duration_days / 30;
  const regularPrice = monthly.price_cents * months;
  const savings = regularPrice - plan.price_cents;
  if (savings <= 0) return null;
  return { months, savings, percentage: Math.floor((savings * 100) / regularPrice) };
}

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

export function Loading({ error = null, loading }: { error?: string | null; loading: boolean }) {
  if (error) return <Alert tone="danger">{error}</Alert>;
  return loading ? <p className="muted" role="status">Cargando…</p> : null;
}

export const dateFmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es-ES") : "—");
export const dateTimeFmt = (iso: string) => new Date(iso).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" });
export const monthLabel = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("es-ES", { month: "short" });
