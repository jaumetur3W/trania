import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode,
  type CSSProperties, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { Icon, type IconName } from "./Icon";

export { Icon } from "./Icon";
export { Avatar, useAuthedImage } from "./Avatar";
export { PhotoUploader } from "./PhotoUploader";
export { ChangePassword } from "./ChangePassword";
export { SegmentedNav, type SegmentItem } from "./SegmentedNav";
export type { IconName } from "./Icon";

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");

/* ---------- Skeleton ---------- */
export function Skeleton({
  width = "100%",
  height = 16,
  rounded,
  className,
  style,
}: {
  width?: number | string;
  height?: number | string;
  rounded?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      aria-hidden="true"
      className={cx("skeleton", className)}
      style={{
        width,
        height,
        borderRadius: rounded ? 999 : undefined,
        ...style,
      }}
    />
  );
}

export function SkeletonLines({ lines = 3, widths }: { lines?: number; widths?: (number | string)[] }) {
  const defaults = ["100%", "84%", "68%", "92%", "76%"];
  return (
    <div className="skeleton-lines" aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} width={widths?.[i] ?? defaults[i % defaults.length]} height={14} />
      ))}
    </div>
  );
}

/* ---------- Button ---------- */
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md" | "lg"; icon?: IconName; busy?: boolean;
};
export function Button({ variant = "primary", size = "md", icon, className, children, type = "button", busy, disabled, ...p }: BtnProps) {
  return (
    <button type={type} className={cx("btn", variant, size !== "md" && size, !children && "icon", className)} disabled={disabled || busy} aria-busy={busy || undefined} {...p}>
      {icon && <Icon name={icon} size={size === "sm" ? 16 : 18} />}{children}
    </button>
  );
}

/* ---------- Card / StatCard ---------- */
export function Card({ title, action, children, flush, className, style }: { title?: ReactNode; action?: ReactNode; children: ReactNode; flush?: boolean; className?: string; style?: CSSProperties }) {
  return (
    <section className={cx("card", flush && "flush", className)} style={style}>
      {(title || action) && <div className="card-head" style={flush ? { padding: "var(--space-5) var(--space-5) 0" } : undefined}><h2>{title}</h2>{action}</div>}
      {children}
    </section>
  );
}
export function StatCard({ label, value, hint, icon, tone, loading }: { label: string; value: ReactNode; hint?: ReactNode; icon?: IconName; tone?: "accent" | "info"; loading?: boolean }) {
  return (
    <div className={cx("card", "stat", tone)}>
      <div className="label">{icon && <Icon name={icon} size={16} />}{label}</div>
      <div className="value">{loading ? <Skeleton width="58%" height="2rem" /> : value}</div>
      {(loading || hint) && <div className="hint">{loading ? <Skeleton width="78%" height={12} /> : hint}</div>}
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

/** Campo de contraseña con un ojo para verla u ocultarla mientras se escribe. Oculta por defecto (y de nuevo al desmontarse). */
export function PasswordInput({ className, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="pw-field">
      <input {...p} type={visible ? "text" : "password"} className={cx("input", className)} />
      <button type="button" className="pw-toggle" aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"} onClick={() => setVisible((v) => !v)}>
        <Icon name={visible ? "eye-off" : "eye"} size={18} />
      </button>
    </span>
  );
}
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select className={cx("select", className)} {...p} />;
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea className={cx("textarea", className)} {...p} />;

/* ---------- Badge / Progress / Alert ---------- */
export type Tone = "success" | "warning" | "info" | "danger" | "primary" | "accent" | "neutral";
export const Badge = ({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) => <span className={cx("badge", tone !== "neutral" && tone)}>{children}</span>;
export function ProgressBar({ value, max = 100, tone, label }: { value: number; max?: number; tone?: "info"; label: string }) {
  const pct = Math.max(0, Math.min(100, max ? (value / max) * 100 : 0));
  return <div className={cx("progress", tone)} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}><i style={{ width: `${pct}%` }} /></div>;
}
export const Alert = ({ tone = "info", children }: { tone?: "info" | "warning" | "danger" | "success"; children: ReactNode }) =>
  <div className={cx("alert", tone)} role={tone === "danger" ? "alert" : "status"}><Icon name="alert" size={18} /><div>{children}</div></div>;

/* ---------- Table ---------- */
export interface Column<T> { header: string; cell: (row: T) => ReactNode; numeric?: boolean }
export function Table<T>({ columns, rows, rowKey, empty = "Sin resultados", loading = false, skeletonRows = 4 }: {
  columns: Column<T>[]; rows: T[]; rowKey: (r: T) => string; empty?: string; loading?: boolean; skeletonRows?: number;
}) {
  if (loading && !rows.length) {
    return (
      <div className="table-wrap" aria-busy="true">
        <table className="table">
          <thead><tr>{columns.map((c) => <th key={c.header} className={c.numeric ? "num" : undefined}>{c.header}</th>)}</tr></thead>
          <tbody>
            {Array.from({ length: skeletonRows }, (_, i) => (
              <tr key={i}>{columns.map((c, j) => <td key={c.header || j} className={c.numeric ? "num" : undefined}><Skeleton width={j === 0 ? "70%" : "55%"} height={14} /></td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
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

export function BarChart({
  data, tone, format = String, label,
}: {
  data: Point[]; tone?: "info" | "primary" | "success"; format?: (n: number) => string; label: string;
}) {
  const W = 480, H = 200, padB = 26, padT = 16, padL = 40, padR = 12;
  const n = Math.max(1, data.length);
  const chartW = W - padL - padR;
  const bw = chartW / n;
  const max = Math.max(1, ...data.map((p) => p.value));
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {[0.5, 1].map((f) => {
        const yVal = padT + (H - padB - padT) * (1 - f);
        return (
          <g key={f}>
            <line className="grid-line" x1={padL} x2={W - padR} y1={yVal} y2={yVal} />
            <text x={padL - 6} y={yVal + 3} textAnchor="end" className="y-label">
              {format(Math.round(max * f))}
            </text>
          </g>
        );
      })}
      {data.map((p, i) => {
        const h = ((H - padB - padT) * p.value) / max;
        return (
          <g key={`${p.label}-${i}`}>
            <rect
              className={cx("bar", tone)}
              x={padL + i * bw + bw * 0.15}
              width={Math.max(bw * 0.7, 2)}
              y={H - padB - h}
              height={Math.max(h, 1)}
              rx="4"
            >
              <title>{`${p.label}: ${format(p.value)}`}</title>
            </rect>
            <text x={padL + i * bw + bw / 2} y={H - 6} textAnchor="middle">
              {p.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function LineChart({
  data, format = String, label, autoBounds = false, tone = "secondary",
}: {
  data: Point[]; format?: (n: number) => string; label: string; autoBounds?: boolean; tone?: "primary" | "secondary" | "success";
}) {
  const [active, setActive] = useState<number | null>(null);
  const W = 480, H = 200, padB = 26, padT = 16, padL = 44, padR = 16;
  const n = data.length;
  const chartW = W - padL - padR;
  const chartH = H - padB - padT;

  const rawMin = n > 0 ? Math.min(...data.map((p) => p.value)) : 0;
  const rawMax = n > 0 ? Math.max(...data.map((p) => p.value)) : 1;
  let min = 0;
  let max = Math.max(1, rawMax);

  if (autoBounds && n > 0) {
    const diff = rawMax - rawMin;
    const margin = diff > 0 ? diff * 0.2 : (rawMax > 0 ? rawMax * 0.05 : 1);
    min = Math.max(0, Math.floor((rawMin - margin) * 10) / 10);
    max = Math.ceil((rawMax + margin) * 10) / 10;
    if (min === max) {
      min = Math.max(0, min - 1);
      max = max + 1;
    }
  }

  const range = max - min || 1;
  const x = (i: number) => (n <= 1 ? padL + chartW / 2 : padL + (i * chartW) / (n - 1));
  const y = (v: number) => padT + chartH * (1 - (v - min) / range);
  const pts = data.map((p, i) => `${x(i)},${y(p.value)}`);
  const activePoint = active !== null && active >= 0 && active < n ? data[active] : null;

  return (
    <div style={{ position: "relative", width: "100%" }}>
      <svg
        className="chart"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={label}
        onMouseLeave={() => setActive(null)}
      >
        {[0, 0.5, 1].map((f) => {
          const yVal = padT + chartH * (1 - f);
          const val = min + range * f;
          return (
            <g key={f}>
              <line className="grid-line" x1={padL} x2={W - padR} y1={yVal} y2={yVal} />
              <text x={padL - 6} y={yVal + 3} textAnchor="end" className="y-label">
                {format(Number(val.toFixed(1)))}
              </text>
            </g>
          );
        })}
        {n > 1 && (
          <polygon
            className={cx("area", tone)}
            points={`${x(0)},${H - padB} ${pts.join(" ")} ${x(n - 1)},${H - padB}`}
          />
        )}
        {n > 1 && <polyline className={cx("line", tone)} points={pts.join(" ")} />}
        {data.map((p, i) => {
          const px = x(i);
          const py = y(p.value);
          const isActive = active === i;
          return (
            <g
              key={`${p.label}-${i}`}
              tabIndex={0}
              role="button"
              aria-label={`${p.label}: ${format(p.value)}`}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              style={{ cursor: "pointer", outline: "none" }}
            >
              <circle
                className={cx("dot", tone)}
                cx={px}
                cy={py}
                r={isActive ? 6 : 4}
                style={isActive ? { stroke: "var(--color-surface)", strokeWidth: 2 } : undefined}
              >
                <title>{`${p.label}: ${format(p.value)}`}</title>
              </circle>
              <text x={px} y={H - 6} textAnchor="middle">
                {p.label}
              </text>
            </g>
          );
        })}
        {activePoint && active !== null && (
          <g className="chart-tooltip-group" pointerEvents="none">
            <line
              className="active-guide"
              x1={x(active)}
              x2={x(active)}
              y1={padT}
              y2={H - padB}
            />
            <rect
              className="active-pill"
              x={Math.max(padL, Math.min(W - padR - 80, x(active) - 40))}
              y={Math.max(4, y(activePoint.value) - 24)}
              width="80"
              height="20"
              rx="4"
            />
            <text
              x={Math.max(padL, Math.min(W - padR - 80, x(active) - 40)) + 40}
              y={Math.max(4, y(activePoint.value) - 24) + 14}
              textAnchor="middle"
              style={{ fill: "var(--color-text-primary)", fontWeight: 600, fontSize: "11px" }}
            >
              {format(activePoint.value)}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

/* ---------- WorkoutCard (se alimentará con datos reales en la Fase 3/4) ---------- */
export function WorkoutCard({ title, exercises, minutes, progress, action, badge = "Hoy", badgeTone = "primary", note, preview, eyebrow, link }: {
  title: string; exercises: number; minutes: number; progress?: number; action?: ReactNode;
  /** Nombres de los ejercicios para echar un vistazo antes de empezar (se muestran los 4 primeros). */
  preview?: string[];
  /** Etiqueta sobre el título («Tu entrenamiento de hoy») y un enlace a su derecha. */
  eyebrow?: ReactNode; link?: ReactNode;
  /** Texto de la insignia: «Hoy · Viernes», «Mañana · Sábado»… (por defecto «Hoy»). */
  badge?: string; badgeTone?: "primary" | "neutral"; note?: ReactNode;
}) {
  return (
    <div className="card workout">
      {(eyebrow || link) && <div className="row between"><span className="eyebrow">{eyebrow}</span>{link}</div>}
      <div className="row between"><h3>{title}</h3><Badge tone={badgeTone}>{badge}</Badge></div>
      <div className="meta"><span><b className="num">{exercises}</b> ejercicios</span><span><b className="num">{minutes}</b> min</span></div>
      {note && <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>{note}</p>}
      {preview && preview.length > 0 && (
        <ul className="workout-preview" aria-label="Ejercicios de la sesión">
          {preview.slice(0, 4).map((n, i) => <li key={i}>{n}</li>)}
          {preview.length > 4 && <li className="more">+{preview.length - 4} más</li>}
        </ul>
      )}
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
            <div
              style={{
                fontSize: "0.95rem",
                fontFamily: "ui-monospace, monospace",
                fontWeight: 600,
                letterSpacing: "0.15em",
                wordBreak: "break-all",
                maxWidth: 320,
                background: "var(--color-surface-raised)",
                color: "var(--color-primary)",
                border: "1px solid var(--color-border)",
                padding: "10px 16px",
                borderRadius: "var(--radius-md)",
              }}
            >
              {String(value ?? "")}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
