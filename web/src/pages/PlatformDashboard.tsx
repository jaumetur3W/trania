import { useState } from "react";
import type { DayPoint, PlatformSummary } from "../api";
import { useApi } from "../hooks";
import { Alert, BarChart, Card, LineChart, ProgressBar, SegmentedNav, Skeleton, StatCard } from "../ui";
import { PageHead } from "./common";
import { ExerciseProposals } from "./ExerciseProposals";

const RANGES = [{ key: "7", label: "7 días" }, { key: "30", label: "30 días" }, { key: "90", label: "90 días" }] as const;
type Range = (typeof RANGES)[number]["key"];

const PLAN_LABEL: Record<string, string> = { free: "Free", solo: "Solo", pro: "Pro", elite: "Elite", personal: "Personal" };
const nf = new Intl.NumberFormat("es-ES");
const n = (v: number) => nf.format(v);

/** «27/11» para el eje; con muchos días se etiqueta solo uno de cada pocos para que no se amontonen. */
const points = (series: DayPoint[]) => {
  const step = series.length > 31 ? 7 : series.length > 14 ? 3 : 1;
  return series.map((p, i) => ({
    label: i % step === 0 || i === series.length - 1 ? new Date(`${p.day}T00:00:00`).toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit" }) : "",
    value: p.value,
  }));
};

const sum = (series: DayPoint[]) => series.reduce((a, p) => a + p.value, 0);

/** Panel del SUPERADMIN cuando no hay ningún gimnasio elegido: cómo va la plataforma en conjunto. */
export default function PlatformDashboard() {
  const [range, setRange] = useState<Range>("30");
  const { data: d, loading, error } = useApi<PlatformSummary>(`/platform/summary?days=${range}`);
  const wait = loading && !d;

  return (
    <>
      <PageHead title="Panel de la plataforma" subtitle="Toda la actividad de TranIA. Elige un gimnasio en la barra superior para ver el suyo." />
      <div style={{ marginBottom: "var(--space-4)" }}>
        <SegmentedNav items={RANGES.map((r) => ({ key: r.key, label: r.label }))} activeKey={range} onChange={(k) => setRange(k as Range)} ariaLabel="Periodo de las gráficas" />
      </div>
      {error && <Alert tone="danger">{error}</Alert>}

      <section aria-label="Resumen" className="grid kpis">
        <StatCard icon="activity" tone="accent" label="Visitas hoy" loading={wait} value={d ? n(d.visits.today) : ""} hint={d ? `${n(d.visits.last_7d)} en 7 días` : undefined} />
        <StatCard icon="users" label="Usuarios" loading={wait} value={d ? n(d.users.total) : ""} hint={d ? `+${n(d.users.new_7d)} esta semana` : undefined} />
        <StatCard icon="user" tone="info" label="Activos (7 días)" loading={wait} value={d ? n(d.users.active_7d) : ""} hint={d ? `${n(d.training.athletes_7d)} han entrenado` : undefined} />
        <StatCard icon="dumbbell" label="Entrenos completados" loading={wait} value={d ? n(d.training.workouts_total) : ""} hint={d ? `${n(d.training.workouts_7d)} en 7 días` : undefined} />
        <StatCard icon="home" label="Gimnasios" loading={wait} value={d ? n(d.gyms.total) : ""} hint={d ? `+${n(d.gyms.new_30d)} en 30 días` : undefined} />
        <StatCard icon="calendar" label="Rutinas activas" loading={wait} value={d ? n(d.training.routines_active) : ""} hint={d ? `${n(d.training.routines_30d)} nuevas en 30 días` : undefined} />
      </section>

      <div className="grid two">
        <Card title={d ? `Visitas a la web · ${n(sum(d.visits.series))} en ${d.days} días` : "Visitas a la web"}>
          {d ? <LineChart label="Visitas por día" data={points(d.visits.series)} tone="primary" /> : <Skeleton height={200} />}
          <p className="muted" style={{ margin: "var(--space-3) 0 0", fontSize: ".8rem" }}>
            Cargas de la web, contadas sin cookies ni identificadores (no se guarda IP ni navegador). Robots excluidos. Total histórico: {d ? n(d.visits.total) : "—"}.
          </p>
        </Card>
        <Card title={d ? `Nuevos usuarios · ${n(sum(d.users.series))} en ${d.days} días` : "Nuevos usuarios"}>
          {d ? <BarChart label="Nuevos usuarios por día" data={points(d.users.series)} tone="info" /> : <Skeleton height={200} />}
        </Card>
        <Card title={d ? `Entrenos completados · ${n(sum(d.training.series))} en ${d.days} días` : "Entrenos completados"}>
          {d ? <BarChart label="Entrenos por día" data={points(d.training.series)} tone="success" /> : <Skeleton height={200} />}
          {d && <p className="muted" style={{ margin: "var(--space-3) 0 0", fontSize: ".8rem" }}>{n(d.training.sets_30d)} series de trabajo registradas en 30 días.</p>}
        </Card>
        <Card title="Quién usa TranIA">
          {d ? <Audience d={d} /> : <Skeleton height={200} />}
        </Card>
      </div>
      <ExerciseProposals />
    </>
  );
}

function Audience({ d }: { d: PlatformSummary }) {
  const total = Math.max(1, d.users.personal + d.users.gym_members + d.users.staff);
  const rows = [
    { label: "Entrenan por su cuenta", value: d.users.personal },
    { label: "Socios de un gimnasio", value: d.users.gym_members },
    { label: "Entrenadores y administradores", value: d.users.staff },
  ];
  const plans = Object.entries(d.gyms.by_plan).sort((a, b) => b[1] - a[1]);
  return (
    <div className="stack" style={{ gap: "var(--space-4)" }}>
      <div className="stack" style={{ gap: "var(--space-3)" }}>
        {rows.map((r) => (
          <div key={r.label}>
            <div className="row between"><span>{r.label}</span><span className="num">{n(r.value)}</span></div>
            <ProgressBar tone="info" label={r.label} value={r.value} max={total} />
          </div>
        ))}
      </div>
      <div>
        <strong style={{ fontSize: ".9rem" }}>Gimnasios por plan</strong>
        {plans.length === 0 ? <p className="muted" style={{ margin: "var(--space-2) 0 0" }}>Aún no hay gimnasios.</p> : (
          <ul className="activity" style={{ marginTop: "var(--space-2)" }}>
            {plans.map(([plan, count]) => <li key={plan}><span>{PLAN_LABEL[plan] ?? plan}</span><span className="num">{n(count)}</span></li>)}
          </ul>
        )}
      </div>
    </div>
  );
}
