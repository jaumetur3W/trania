import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  api,
  http,
  type ExerciseAnalysis,
  type ProgressPointData,
  type RecordRow,
  type Recommendation,
  type WorkoutSummary,
} from "../api";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, LineChart, BarChart, Modal, SegmentedNav, Select, Table, type SegmentItem } from "../ui";
import { Loading, PageHead, dateFmt, dateTimeFmt, useAction } from "./common";
import { kg } from "../lib";
import { BodyMeasurementsView, WellnessRecoveryView } from "./Body";

const KIND: Record<string, { label: string; tone: "success" | "info" | "warning" | "primary" | "neutral" }> = {
  increase_load: { label: "Subir carga", tone: "success" }, maintain: { label: "Mantener", tone: "neutral" }, add_reps: { label: "Más repeticiones", tone: "info" },
  decrease_load: { label: "Bajar carga", tone: "warning" }, deload: { label: "Descarga", tone: "warning" }, decrease_volume: { label: "Menos volumen", tone: "warning" },
  change_rep_range: { label: "Cambiar rango", tone: "info" }, substitute: { label: "Sustituir ejercicio", tone: "info" }, review_plan: { label: "Revisar plan", tone: "primary" },
};
const CONF = { low: "confianza baja", medium: "confianza media", high: "confianza alta" } as const;
const REC_KIND: Record<string, string> = { max_weight: "Peso máximo", est_1rm: "1RM estimado", max_reps: "Repeticiones máx." };

export function RecommendationCard({ r, canResolve, onChange }: { r: Recommendation; canResolve: boolean; onChange: () => void }) {
  const act = useAction();
  const k = KIND[r.kind] ?? { label: r.kind, tone: "neutral" as const };
  const resolve = async (what: "apply" | "dismiss") => { if (await act.run(() => http.post(`/recommendations/${r.id}/${what}`))) onChange(); };
  return (
    <Card>
      <div className="row between"><div className="row"><Badge tone={k.tone}>{k.label}</Badge>{r.exercise_name && <strong>{r.exercise_name}</strong>}</div><span className="muted" style={{ fontSize: ".78rem" }}>{CONF[r.confidence]}</span></div>
      <p style={{ margin: "var(--space-3) 0" }}>{r.message}</p>
      <details><summary className="muted">¿Por qué?</summary><ul>{r.reasons.map((x, i) => <li key={i}>{x}</li>)}</ul></details>
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      {canResolve && r.status === "pending" && (
        <div className="row" style={{ marginTop: "var(--space-3)" }}>
          <Button size="sm" disabled={act.busy} onClick={() => resolve("apply")}>Aceptar</Button>
          <Button size="sm" variant="ghost" disabled={act.busy} onClick={() => resolve("dismiss")}>Descartar</Button>
        </div>)}
    </Card>
  );
}

function AnalyzePlateauModal({ exerciseId, onClose }: { exerciseId: string; onClose: () => void }) {
  const [data, setData] = useState<ExerciseAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.explain.exercise(exerciseId)
      .then(setData)
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false));
  }, [exerciseId]);

  const list = (title: string, items: string[]) => items.length > 0 && (
    <div style={{ marginTop: "var(--space-2)" }}>
      <strong>{title}</strong>
      <ul style={{ margin: "var(--space-1) 0 0", paddingLeft: "1.2rem", fontSize: "0.9rem" }}>
        {items.map((x, i) => <li key={i}>{x}</li>)}
      </ul>
    </div>
  );

  return (
    <Modal title={`Análisis de progreso: ${data?.exercise_name || "Ejercicio"}`} onClose={onClose}>
      {loading ? (
        <p className="muted">Analizando tu historial con el motor de progresión…</p>
      ) : error ? (
        <Alert tone="danger">{error}</Alert>
      ) : data ? (
        <div className="stack" style={{ gap: "var(--space-3)" }}>
          <div className="row between" style={{ alignItems: "center" }}>
            <Badge tone={data.stalled ? "warning" : "success"}>{data.stalled ? "Posible estancamiento" : "Motor " + data.engine_version}</Badge>
            <span className="muted" style={{ fontSize: "0.85rem" }}>{CONF[data.confidence]}</span>
          </div>
          <p style={{ margin: 0, lineHeight: 1.6, fontSize: "0.95rem" }}>{data.message}</p>
          {list("Hechos registrados:", data.facts)}
          {list("Estimaciones (1RM Epley):", data.estimates)}
          {list("¿Por qué?", data.reasons)}
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <Button variant="secondary" onClick={onClose}>Cerrar</Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

/** Marcas, recomendaciones, historial y evolución por ejercicio. `base` = "/me" o "/members/{id}". */
export function ProgressPanel({ base, canResolve }: { base: string; canResolve: boolean }) {
  const recs = useApi<Recommendation[]>(`${base}/recommendations${base === "/me" ? "?status=pending" : "?status=pending"}`);
  const records = useApi<RecordRow[]>(`${base}/records`);
  const history = useApi<WorkoutSummary[]>(`${base}/workouts`);
  const [exId, setExId] = useState("");
  const [exMetric, setExMetric] = useState<"1rm" | "volume">("1rm");
  const [showPlateauModal, setShowPlateauModal] = useState(false);
  const exercises = Array.from(new Map((records.data ?? []).map((r) => [r.exercise_id, r.exercise_name])).entries());
  const selected = exId || exercises[0]?.[0] || "";
  const points = useApi<ProgressPointData[]>(selected ? `${base}/exercises/${selected}/progress` : null);

  const completedWorkouts = (history.data ?? [])
    .filter((w) => w.status === "completed")
    .sort((a, b) => a.started_at.localeCompare(b.started_at))
    .slice(-12);

  const selectedExerciseName = exercises.find(([id]) => id === selected)?.[1] ?? "Ejercicio";

  return (
    <div className="stack">
      <h2>Recomendaciones</h2>
      <Loading error={recs.error} loading={recs.loading} />
      {recs.data?.length === 0 && <p className="muted">No hay recomendaciones pendientes. Termina una sesión para recibirlas.</p>}
      <div className="grid two">{recs.data?.map((r) => <RecommendationCard key={r.id} r={r} canResolve={canResolve} onChange={recs.reload} />)}</div>

      <h2>Evolución</h2>
      {exercises.length === 0 ? <p className="muted">Aún no hay marcas registradas.</p> : (
        <Card
          title={`Evolución: ${selectedExerciseName}`}
          action={
            <div className="row" style={{ gap: "var(--space-2)", flexWrap: "wrap", alignItems: "center" }}>
              {base === "/me" && (
                <Button size="sm" variant="secondary" icon="sparkles" onClick={() => setShowPlateauModal(true)}>
                  Analizar mi progreso
                </Button>
              )}
              <div className="row" style={{ gap: "var(--space-1)" }}>
                <Button size="sm" variant={exMetric === "1rm" ? "primary" : "ghost"} onClick={() => setExMetric("1rm")}>1RM</Button>
                <Button size="sm" variant={exMetric === "volume" ? "primary" : "ghost"} onClick={() => setExMetric("volume")}>Volumen</Button>
              </div>
              <Select aria-label="Ejercicio" value={selected} onChange={(e) => setExId(e.target.value)}>
                {exercises.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
              </Select>
            </div>
          }
        >
          {points.data && points.data.length > 1 ? (
            <LineChart
              label={`Evolución de ${exMetric === "1rm" ? "1RM estimado" : "volumen acumulado"} de ${selectedExerciseName}`}
              data={points.data.map((p) => ({
                label: new Date(p.on).toLocaleDateString("es-ES", { day: "2-digit", month: "short" }),
                value: exMetric === "1rm" ? (p.est_1rm ?? p.top_weight_kg) : Math.round(p.volume_kg),
              }))}
              format={(n) => `${n} kg`}
              autoBounds={true}
              tone={exMetric === "1rm" ? "secondary" : "primary"}
            />
          ) : (
            <p className="muted">Necesitas al menos dos sesiones completadas con este ejercicio para ver la gráfica.</p>
          )}
        </Card>
      )}

      {completedWorkouts.length > 1 && (
        <Card title="Volumen total de entrenamiento por sesión">
          <BarChart
            label="Volumen total por sesión"
            tone="info"
            data={completedWorkouts.map((w) => ({
              label: new Date(w.started_at).toLocaleDateString("es-ES", { day: "2-digit", month: "short" }),
              value: Math.round(w.volume_kg),
            }))}
            format={(n) => `${n.toLocaleString("es-ES")} kg`}
          />
        </Card>
      )}

      {showPlateauModal && selected && (
        <AnalyzePlateauModal exerciseId={selected} onClose={() => setShowPlateauModal(false)} />
      )}

      <Card title="Marcas personales" flush>{records.data && <Table rows={records.data} rowKey={(r) => r.exercise_id + r.kind} empty="Sin marcas todavía" columns={[
        { header: "Ejercicio", cell: (r) => r.exercise_name }, { header: "Marca", cell: (r) => REC_KIND[r.kind] },
        { header: "Valor", numeric: true, cell: (r) => <span className="num">{r.kind === "max_reps" ? `${r.value} rep` : kg(r.value)}</span> },
        { header: "Fecha", cell: (r) => dateFmt(r.achieved_at) }]} />}</Card>

      <Card title="Historial de sesiones" flush>{history.data && <Table rows={history.data} rowKey={(w) => w.id} empty="Aún no has entrenado" columns={[
        { header: "Fecha", cell: (w) => dateTimeFmt(w.started_at) }, { header: "Sesión", cell: (w) => w.session_name },
        { header: "Estado", cell: (w) => <Badge tone={w.status === "completed" ? "success" : w.status === "abandoned" ? "neutral" : "info"}>{w.status === "completed" ? "Completada" : w.status === "abandoned" ? "Abandonada" : "En curso"}</Badge> },
        { header: "Series", numeric: true, cell: (w) => <span className="num">{w.working_sets}</span> },
        { header: "Volumen", numeric: true, cell: (w) => <span className="num">{Math.round(w.volume_kg)} kg</span> }]} />}</Card>
    </div>
  );
}

type ProgressSubTab = "records" | "body" | "recovery";

const PROGRESS_TABS: SegmentItem<ProgressSubTab>[] = [
  { key: "records", label: "Evolución y Marcas", icon: "activity" },
  { key: "body", label: "Medidas corporales", icon: "chart" },
  { key: "recovery", label: "Recuperación y Wellness", icon: "shield" },
];

/** Pantalla unificada «Progreso» del área de socio. */
export default function ProgressPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initial = searchParams.get("tab") as ProgressSubTab;
  const [subTab, setSubTab] = useState<ProgressSubTab>(
    initial === "body" || initial === "recovery" ? initial : "records"
  );

  const handleTabChange = (t: ProgressSubTab) => {
    setSubTab(t);
    setSearchParams(t === "records" ? {} : { tab: t }, { replace: true });
  };

  return (
    <>
      <PageHead
        title="Progreso"
        subtitle={
          subTab === "records"
            ? "Evolución de cargas, marcas personales (PRs) e historial de entrenamientos"
            : subTab === "body"
            ? "Composición corporal, peso, perímetros y evolución física"
            : "Recuperación diaria, estado de adaptación y gestión de fatiga"
        }
      />

      <SegmentedNav
        items={PROGRESS_TABS}
        activeKey={subTab}
        onChange={handleTabChange}
        ariaLabel="Subsecciones de progreso"
      />

      {subTab === "records" && <ProgressPanel base="/me" canResolve={true} />}
      {subTab === "body" && <BodyMeasurementsView />}
      {subTab === "recovery" && <WellnessRecoveryView />}
    </>
  );
}
