import { useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode,
  type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { Icon, type IconName } from "./Icon";

export { Icon } from "./Icon";
export { Avatar, useAuthedImage } from "./Avatar";
export { PhotoUploader } from "./PhotoUploader";
export { ChangePassword } from "./ChangePassword";
export type { IconName } from "./Icon";

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");

/* ---------- Button ---------- */
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md" | "lg"; icon?: IconName;
};
export function Button({ variant = "primary", size = "md", icon, className, children, type = "button", ...p }: BtnProps) {
  return (
    <button type={type} className={cx("btn", variant, size !== "md" && size, !children && "icon", className)} {...p}>
      {icon && <Icon name={icon} size={size === "sm" ? 16 : 18} />}{children}
    </button>
  );
}

/* ---------- Card / StatCard ---------- */
export function Card({ title, action, children, flush, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; flush?: boolean; className?: string }) {
  return (
    <section className={cx("card", flush && "flush", className)}>
      {(title || action) && <div className="card-head" style={flush ? { padding: "var(--space-5) var(--space-5) 0" } : undefined}><h2>{title}</h2>{action}</div>}
      {children}
    </section>
  );
}
export function StatCard({ label, value, hint, icon, tone }: { label: string; value: ReactNode; hint?: ReactNode; icon?: IconName; tone?: "accent" | "info" }) {
  return (
    <div className={cx("card", "stat", tone)}>
      <div className="label">{icon && <Icon name={icon} size={16} />}{label}</div>
      <div className="value">{value}</div>
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

/* ---------- Fields ---------- */
export function Field({ label, error, children }: { label: string; error?: string | null; children: ReactNode }) {
  return (
    <div className="field-group">
      <label className="field"><span>{label}</span>{children}</label>
      {error && <span className="err" role="alert">{error}</span>}
    </div>
  );
}
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input className={cx("input", className)} {...p} />;
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select className={cx("select", className)} {...p} />;
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea className={cx("textarea", className)} {...p} />;

/* ---------- Badge / Progress / Alert ---------- */
export type Tone = "success" | "warning" | "info" | "danger" | "primary" | "neutral";
export const Badge = ({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) => <span className={cx("badge", tone !== "neutral" && tone)}>{children}</span>;
export function ProgressBar({ value, max = 100, tone, label }: { value: number; max?: number; tone?: "info"; label: string }) {
  const pct = Math.max(0, Math.min(100, max ? (value / max) * 100 : 0));
  return <div className={cx("progress", tone)} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}><i style={{ width: `${pct}%` }} /></div>;
}
export const Alert = ({ tone = "info", children }: { tone?: "info" | "warning" | "danger" | "success"; children: ReactNode }) =>
  <div className={cx("alert", tone)} role={tone === "danger" ? "alert" : "status"}><Icon name="alert" size={18} /><div>{children}</div></div>;

/* ---------- Table ---------- */
export interface Column<T> { header: string; cell: (row: T) => ReactNode; numeric?: boolean }
export function Table<T>({ columns, rows, rowKey, empty = "Sin resultados" }: { columns: Column<T>[]; rows: T[]; rowKey: (r: T) => string; empty?: string }) {
  if (!rows.length) return <div className="empty">{empty}</div>;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr>{columns.map((c) => <th key={c.header} className={c.numeric ? "num" : undefined}>{c.header}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={rowKey(r)}>{columns.map((c) => <td key={c.header} className={c.numeric ? "num" : undefined}>{c.cell(r)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

/* ---------- Modal (accesible: role=dialog, Esc, foco inicial y retorno) ---------- */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("input,select,textarea,button")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); prev?.focus(); };
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={id} ref={ref}>
        <div className="card-head" style={{ margin: 0 }}><h2 id={id}>{title}</h2><Button variant="ghost" icon="x" aria-label="Cerrar" onClick={onClose} /></div>
        {children}
      </div>
    </div>
  );
}

/* ---------- Charts (SVG, sin dependencias) ---------- */
export interface Point { label: string; value: number }
function scale(points: Point[]) { return Math.max(1, ...points.map((p) => p.value)); }

export function BarChart({ data, tone, format = String, label }: { data: Point[]; tone?: "info"; format?: (n: number) => string; label: string }) {
  const W = 480, H = 200, padB = 24, padT = 12, n = Math.max(1, data.length), bw = W / n, max = scale(data);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {[0.5, 1].map((f) => <line key={f} className="grid-line" x1="0" x2={W} y1={padT + (H - padB - padT) * (1 - f)} y2={padT + (H - padB - padT) * (1 - f)} />)}
      {data.map((p, i) => {
        const h = ((H - padB - padT) * p.value) / max;
        return (
          <g key={p.label}>
            <rect className={cx("bar", tone)} x={i * bw + bw * 0.2} width={bw * 0.6} y={H - padB - h} height={Math.max(h, 1)} rx="6"><title>{`${p.label}: ${format(p.value)}`}</title></rect>
            <text x={i * bw + bw / 2} y={H - 6} textAnchor="middle">{p.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function LineChart({ data, format = String, label }: { data: Point[]; format?: (n: number) => string; label: string }) {
  const W = 480, H = 200, padB = 24, padT = 12, n = data.length, max = scale(data);
  const x = (i: number) => (n <= 1 ? W / 2 : 16 + (i * (W - 32)) / (n - 1));
  const y = (v: number) => padT + (H - padB - padT) * (1 - v / max);
  const pts = data.map((p, i) => `${x(i)},${y(p.value)}`);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {[0.5, 1].map((f) => <line key={f} className="grid-line" x1="0" x2={W} y1={padT + (H - padB - padT) * (1 - f)} y2={padT + (H - padB - padT) * (1 - f)} />)}
      {n > 1 && <polygon className="area" points={`${x(0)},${H - padB} ${pts.join(" ")} ${x(n - 1)},${H - padB}`} />}
      {n > 1 && <polyline className="line" points={pts.join(" ")} />}
      {data.map((p, i) => <g key={p.label}><circle className="dot" cx={x(i)} cy={y(p.value)} r="4"><title>{`${p.label}: ${format(p.value)}`}</title></circle><text x={x(i)} y={H - 6} textAnchor="middle">{p.label}</text></g>)}
    </svg>
  );
}

/* ---------- WorkoutCard (se alimentará con datos reales en la Fase 3/4) ---------- */
export function WorkoutCard({ title, exercises, minutes, progress, action }: { title: string; exercises: number; minutes: number; progress?: number; action?: ReactNode }) {
  return (
    <div className="card workout">
      <div className="row between"><h3>{title}</h3><Badge tone="primary">Hoy</Badge></div>
      <div className="meta"><span><b className="num">{exercises}</b> ejercicios</span><span><b className="num">{minutes}</b> min</span></div>
      {progress !== undefined && <ProgressBar value={progress} label={`Progreso de ${title}`} />}
      {action}
    </div>
  );
}

/* ---------- Helpers de formato ---------- */
export const money = (cents: number, currency = "EUR") =>
  new Intl.NumberFormat("es-ES", { style: "currency", currency }).format(cents / 100);

/* ---------- QrCode (fondo blanco obligatorio para que los lectores lo reconozcan) ---------- */
import qrcode from "qrcode-generator";
import { useState } from "react";
export function QrCode({ value, size = 180, label }: { value: unknown; size?: number; label: string }) {
  const [open, setOpen] = useState(false);
  let svg = "";
  if (typeof value === "string" && value) {
    try { const q = qrcode(0, "M"); q.addData(value); q.make(); svg = q.createSvgTag({ cellSize: 6, margin: 0, scalable: true }); } catch { svg = ""; }
  }
  if (!svg) return <p className="muted">QR no disponible</p>;
  return (
    <>
      <button type="button" className="qr" aria-label={label} style={{ width: size, border: "none", background: "transparent", padding: 0, cursor: "pointer" }} onClick={() => setOpen(true)}>
        <div style={{ background: "#fff", padding: 8, borderRadius: 12, boxShadow: "0 0 0 1px rgba(0,0,0,.08)" }} dangerouslySetInnerHTML={{ __html: svg }} />
      </button>
      {open && (
        <Modal title="Código de acceso" onClose={() => setOpen(false)}>
          <div className="stack" style={{ alignItems: "center", textAlign: "center" }}>
            <div className="qr" style={{ width: 260 }} dangerouslySetInnerHTML={{ __html: svg }} />
            <p className="muted" style={{ maxWidth: 320 }}>Muestra este código en la recepción. Es personal y no debe compartirse.</p>
            <div style={{ fontSize: 12, letterSpacing: 1, wordBreak: "break-all", maxWidth: 320, background: "#fff", border: "1px solid var(--line)", padding: 8, borderRadius: 8 }}>{String(value ?? "")}</div>
          </div>
        </Modal>
      )}
    </>
  );
}
