import { useState } from "react";
import { Link } from "react-router-dom";
import { http } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Input, LineChart, Select, Skeleton, SkeletonLines, StatCard, Table } from "../ui";
import { FormBody, PageHead, dateFmt, useAction } from "./common";

interface Measurement { id: string; measured_on: string; weight_kg: number | null; waist_cm: number | null; hip_cm: number | null; neck_cm: number | null; body_fat_pct: number | null }
interface Summary {
  latest: Measurement | null; height_cm: number | null; bmi: number | null; waist_hip_ratio: number | null; est_body_fat_pct: number | null;
  weight_change_30d: number | null; weight_trend_per_week: number | null; goal_feedback: string; disclaimer: string;
}
interface Checkin { id: string; checkin_on: string; score: number; band: "good" | "moderate" | "low"; factors: string[]; advice: string }
interface Adaptation { status: string; reasons: string[]; suggestions: string[]; confidence: string; disclaimer: string }

const BAND = { good: ["success", "Buena"], moderate: ["warning", "Intermedia"], low: ["danger", "Baja"] } as const;
const STATUS: Record<string, string> = {
  adapting: "Te estás adaptando bien", plateau: "Estancamiento", accumulating_fatigue: "Fatiga acumulada",
  deload_due: "Toca una semana de descarga", insufficient_data: "Aún faltan datos",
};
const num = (v: string) => (v === "" ? undefined : Number(v.replace(",", ".")));
const SCALE = [1, 2, 3, 4, 5];

function NeedsProfile() {
  return <Alert tone="info">Para guardar datos de salud necesitas tu perfil deportivo con el consentimiento aceptado. <Link to="/training">Completar perfil</Link></Alert>;
}

function MeasureForm({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ weight_kg: "", waist_cm: "", hip_cm: "", neck_cm: "", body_fat_pct: "" });
  const { run, busy, error } = useAction();
  const submit = async () => {
    const body = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, num(v)]).filter(([, v]) => v !== undefined));
    if (await run(() => http.put("/me/measurements", body))) { setF({ weight_kg: "", waist_cm: "", hip_cm: "", neck_cm: "", body_fat_pct: "" }); onDone(); }
  };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <FormBody onSubmit={submit} busy={busy} error={error} submitLabel="Guardar medidas de hoy">
      <div className="grid two" style={{ gap: "var(--space-3)" }}>
        <Field label="Peso (kg)"><Input inputMode="decimal" value={f.weight_kg} onChange={set("weight_kg")} /></Field>
        <Field label="% graso (si lo conoces)"><Input inputMode="decimal" value={f.body_fat_pct} onChange={set("body_fat_pct")} /></Field>
        <Field label="Cintura (cm)"><Input inputMode="decimal" value={f.waist_cm} onChange={set("waist_cm")} /></Field>
        <Field label="Cadera (cm)"><Input inputMode="decimal" value={f.hip_cm} onChange={set("hip_cm")} /></Field>
        <Field label="Cuello (cm)"><Input inputMode="decimal" value={f.neck_cm} onChange={set("neck_cm")} /></Field>
      </div>
    </FormBody>
  );
}

function CheckinForm({ onDone }: { onDone: (c: Checkin) => void }) {
  const [f, setF] = useState({ sleep_hours: "7", sleep_quality: "3", soreness: "2", stress: "2", energy: "3", resting_hr: "" });
  const { run, busy, error } = useAction();
  const submit = async () => {
    await run(async () => {
      const c = await http.put<Checkin>("/me/recovery", {
        sleep_hours: num(f.sleep_hours), sleep_quality: Number(f.sleep_quality), soreness: Number(f.soreness),
        stress: Number(f.stress), energy: Number(f.energy), resting_hr: num(f.resting_hr) ?? null,
      });
      onDone(c);
    });
  };
  const scale = (k: "sleep_quality" | "soreness" | "stress" | "energy", label: string, lo: string, hi: string) => (
    <Field label={`${label} (1 = ${lo}, 5 = ${hi})`}>
      <Select value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}>{SCALE.map((n) => <option key={n} value={n}>{n}</option>)}</Select>
    </Field>
  );
  return (
    <FormBody onSubmit={submit} busy={busy} error={error} submitLabel="Registrar cómo estoy hoy">
      <div className="grid two" style={{ gap: "var(--space-3)" }}>
        <Field label="Horas de sueño"><Input inputMode="decimal" required value={f.sleep_hours} onChange={(e) => setF({ ...f, sleep_hours: e.target.value })} /></Field>
        <Field label="Pulso en reposo (opcional)"><Input inputMode="numeric" value={f.resting_hr} onChange={(e) => setF({ ...f, resting_hr: e.target.value })} /></Field>
        {scale("sleep_quality", "Calidad del sueño", "mala", "excelente")}
        {scale("soreness", "Agujetas / fatiga muscular", "nada", "mucha")}
        {scale("stress", "Estrés", "bajo", "alto")}
        {scale("energy", "Energía", "baja", "alta")}
      </div>
    </FormBody>
  );
}

function useSafeAuth() {
  try {
    return useAuth();
  } catch {
    return { me: null };
  }
}

export function BodyMeasurementsView() {
  const sum = useApi<Summary>("/me/body-summary");
  const list = useApi<Measurement[]>("/me/measurements?limit=30");
  const [metric, setMetric] = useState<"weight" | "waist" | "fat">("weight");
  const reload = () => { sum.reload(); list.reload(); };
  const noProfile = (sum.error ?? "").toLowerCase().includes("perfil");
  const s = sum.data;

  const measurements = [...(list.data ?? [])].sort((a, b) => a.measured_on.localeCompare(b.measured_on));
  const chartPoints = measurements
    .map((m) => {
      const val = metric === "weight" ? m.weight_kg : metric === "waist" ? m.waist_cm : m.body_fat_pct;
      if (val === null || val === undefined) return null;
      const d = new Date(m.measured_on);
      const label = d.toLocaleDateString("es-ES", { day: "2-digit", month: "short" });
      return { label, value: val };
    })
    .filter((p): p is { label: string; value: number } => p !== null);

  const formatValue = (v: number) => {
    if (metric === "weight") return `${v} kg`;
    if (metric === "waist") return `${v} cm`;
    return `${v} %`;
  };

  const metricTitle = metric === "weight" ? "Evolución del peso corporal" : metric === "waist" ? "Evolución de cintura" : "Evolución del % graso";

  return (
    <div className="stack" style={{ gap: "var(--space-4)" }}>
      {!noProfile && sum.error && <Alert tone="danger">{sum.error}</Alert>}
      <Alert tone="info">{s?.disclaimer ?? "Son indicadores orientativos: no son un diagnóstico ni sustituyen a un profesional sanitario."}</Alert>
      {!noProfile && (sum.loading && !s) ? (
        <>
          <div className="grid kpis">
            <StatCard tone="accent" icon="activity" label="Peso actual" value="" loading />
            <StatCard icon="chart" label="IMC (orientativo)" value="" loading />
            <StatCard tone="info" icon="chart" label="% graso estimado" value="" loading />
          </div>
          <Card title="Tu tendencia corporal"><SkeletonLines lines={2} /></Card>
        </>
      ) : s ? (
        <>
          <div className="grid kpis">
            <StatCard tone="accent" icon="activity" label="Peso actual" value={s.latest?.weight_kg ? `${s.latest.weight_kg} kg` : "—"}
              hint={s.weight_change_30d !== null && s.weight_change_30d !== undefined ? `${s.weight_change_30d > 0 ? "+" : ""}${s.weight_change_30d} kg en 30 días` : "Registra tu peso para ver la tendencia"} />
            <StatCard icon="chart" label="IMC (orientativo)" value={s.bmi ?? "—"} hint={s.height_cm ? `Altura ${s.height_cm} cm` : "Añade tu altura en el perfil"} />
            <StatCard tone="info" icon="chart" label="% graso estimado" value={s.est_body_fat_pct !== null && s.est_body_fat_pct !== undefined ? `${s.est_body_fat_pct} %` : "—"} hint="Estimación con cintura y cuello" />
          </div>
          <Card title="Tu tendencia corporal"><p>{s.goal_feedback}</p></Card>
        </>
      ) : null}

      <Card
        title={metricTitle}
        action={
          <div className="row" style={{ gap: "var(--space-2)" }}>
            <Button size="sm" variant={metric === "weight" ? "primary" : "ghost"} onClick={() => setMetric("weight")}>Peso</Button>
            <Button size="sm" variant={metric === "waist" ? "primary" : "ghost"} onClick={() => setMetric("waist")}>Cintura</Button>
            <Button size="sm" variant={metric === "fat" ? "primary" : "ghost"} onClick={() => setMetric("fat")}>% Graso</Button>
          </div>
        }
      >
        {list.loading && !list.data ? (
          <Skeleton height={200} />
        ) : chartPoints.length > 1 ? (
          <LineChart
            label={metricTitle}
            data={chartPoints}
            format={formatValue}
            autoBounds={true}
            tone={metric === "weight" ? "primary" : "secondary"}
          />
        ) : (
          <p className="muted">
            {measurements.length === 0
              ? "Registra al menos dos medidas para visualizar tu gráfica de evolución."
              : `Solo hay 1 registro de ${metric === "weight" ? "peso" : metric === "waist" ? "cintura" : "% graso"}. Añade al menos dos para ver la tendencia.`}
          </p>
        )}
      </Card>

      <Card title="Registrar medidas de hoy">
        <MeasureForm onDone={reload} />
      </Card>

      {noProfile && <NeedsProfile />}

      <Card title="Historial de medidas corporales" flush>
        <Table loading={list.loading && !list.data} rows={list.data ?? []} empty="Todavía no has registrado medidas." rowKey={(m) => m.id} columns={[
          { header: "Fecha", cell: (m) => dateFmt(m.measured_on) },
          { header: "Peso", cell: (m) => m.weight_kg !== null && m.weight_kg !== undefined ? `${m.weight_kg} kg` : "—" },
          { header: "Cintura", cell: (m) => m.waist_cm !== null && m.waist_cm !== undefined ? `${m.waist_cm} cm` : "—" },
          { header: "Cadera", cell: (m) => m.hip_cm !== null && m.hip_cm !== undefined ? `${m.hip_cm} cm` : "—" },
          { header: "Cuello", cell: (m) => m.neck_cm !== null && m.neck_cm !== undefined ? `${m.neck_cm} cm` : "—" },
          { header: "% Graso", cell: (m) => m.body_fat_pct !== null && m.body_fat_pct !== undefined ? `${m.body_fat_pct} %` : "—" },
        ]} />
      </Card>
    </div>
  );
}

export function WellnessRecoveryView() {
  const { me } = useSafeAuth();
  const adapt = useApi<Adaptation>("/me/adaptation");
  const [today, setToday] = useState<Checkin | null>(null);

  const isPlanGated =
    me?.gym_plan_tier === "free" ||
    (me?.gym_plan_features && !me.gym_plan_features.includes("wellness")) ||
    (adapt.error && (adapt.error.toLowerCase().includes("wellness") || adapt.error.includes("403")));

  if (isPlanGated) {
    return (
      <Card>
        <div
          className="stack"
          style={{
            textAlign: "center",
            padding: "var(--space-6) var(--space-4)",
            gap: "var(--space-3)",
            maxWidth: 540,
            margin: "0 auto",
          }}
        >
          <div style={{ fontSize: "2.6rem" }}>🔒</div>
          <h2>Módulo Wellness y Recuperación</h2>
          <p className="muted">
            Tu centro deportivo actual ({me?.gym_name ?? "tu gimnasio"}) cuenta con el plan{" "}
            <strong>FREE</strong> de TranIA. El motor de autoregulación diaria, cuestionarios de recuperación y detección de fatiga está disponible en los planes PRO y ELITE.
          </p>
          <Alert tone="info">
            <strong>Tus datos se conservan:</strong> Si previamente registraste datos de bienestar, continúan guardados de forma segura y se activarán al disponer de un plan PRO o ELITE.
          </Alert>
          <p style={{ fontSize: ".85rem", color: "var(--color-text-muted)" }}>
            Para habilitar este módulo, el administrador del centro puede actualizar la suscripción del gimnasio.
          </p>
        </div>
      </Card>
    );
  }

  return (
    <div className="stack" style={{ gap: "var(--space-4)" }}>
      <Card title="Cuestionario de recuperación de hoy">
        <CheckinForm onDone={setToday} />
        {today && (
          <div className="stack" style={{ marginTop: "var(--space-3)" }} role="status">
            <div className="row">
              <strong>{today.score}/100</strong>
              <Badge tone={BAND[today.band][0]}>{BAND[today.band][1]}</Badge>
            </div>
            {today.factors.length > 0 && <ul>{today.factors.map((x) => <li key={x}>{x}</li>)}</ul>}
            <p>{today.advice}</p>
          </div>
        )}
      </Card>

      <Card title="Adaptación física y estado de fatiga">
        {adapt.error && <Alert tone="danger">{adapt.error}</Alert>}
        {adapt.loading && !adapt.data ? (
          <SkeletonLines lines={3} widths={["45%", "90%", "78%"]} />
        ) : adapt.data ? (
          <div className="stack">
            <div className="row">
              <strong>{STATUS[adapt.data.status] ?? adapt.data.status}</strong>
              <Badge tone="neutral">Confianza {adapt.data.confidence}</Badge>
            </div>
            {adapt.data.reasons.length > 0 && <ul>{adapt.data.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
            <ul>{adapt.data.suggestions.map((r) => <li key={r}>{r}</li>)}</ul>
          </div>
        ) : null}
      </Card>
    </div>
  );
}

/** Redirección o renderizado de compatibilidad para /body y /wellness */
export default function Body() {
  return (
    <>
      <PageHead title="Cuerpo y recuperación" subtitle="Tus medidas corporales y estado de recuperación" />
      <BodyMeasurementsView />
      <WellnessRecoveryView />
    </>
  );
}
