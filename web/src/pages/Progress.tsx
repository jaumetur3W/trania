import { useState } from "react";
import { http, type ProgressPointData, type RecordRow, type Recommendation, type WorkoutSummary } from "../api";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, LineChart, Select, Table } from "../ui";
import { Loading, dateFmt, dateTimeFmt, useAction } from "./common";
import { kg } from "../lib";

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

/** Marcas, recomendaciones, historial y evolución por ejercicio. `base` = "/me" o "/members/{id}". */
export function ProgressPanel({ base, canResolve }: { base: string; canResolve: boolean }) {
  const recs = useApi<Recommendation[]>(`${base}/recommendations${base === "/me" ? "?status=pending" : "?status=pending"}`);
  const records = useApi<RecordRow[]>(`${base}/records`);
  const history = useApi<WorkoutSummary[]>(`${base}/workouts`);
  const [exId, setExId] = useState("");
  const exercises = Array.from(new Map((records.data ?? []).map((r) => [r.exercise_id, r.exercise_name])).entries());
  const selected = exId || exercises[0]?.[0] || "";
  const points = useApi<ProgressPointData[]>(selected ? `${base}/exercises/${selected}/progress` : null);
  return (
    <div className="stack">
      <h2>Recomendaciones</h2>
      <Loading error={recs.error} loading={recs.loading} />
      {recs.data?.length === 0 && <p className="muted">No hay recomendaciones pendientes. Termina una sesión para recibirlas.</p>}
      <div className="grid two">{recs.data?.map((r) => <RecommendationCard key={r.id} r={r} canResolve={canResolve} onChange={recs.reload} />)}</div>

      <h2>Evolución</h2>
      {exercises.length === 0 ? <p className="muted">Aún no hay marcas registradas.</p> : (
        <Card title="Evolución del 1RM estimado" action={<Select aria-label="Ejercicio" value={selected} onChange={(e) => setExId(e.target.value)}>{exercises.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</Select>}>
          {points.data && points.data.length > 1
            ? <LineChart label="Evolución del 1RM estimado" data={points.data.map((p) => ({ label: new Date(p.on).toLocaleDateString("es-ES", { day: "2-digit", month: "short" }), value: p.est_1rm ?? p.top_weight_kg }))} format={(n) => `${n} kg`} />
            : <p className="muted">Necesitas al menos dos sesiones completadas para ver la gráfica.</p>}
        </Card>)}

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
