import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { http, type Exercise, type ExerciseLog, type LoggedSet, type WorkoutLogData } from "../api";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Input, Modal, ProgressBar } from "../ui";
import { defaultWeight, kg, mmss, useCountdown } from "../lib";
import { Loading, PageHead, useAction } from "./common";
import { RecommendationCard } from "./Progress";
import { MUSCLE } from "./labels";

const FEELING = ["Fatal", "Mal", "Normal", "Bien", "Genial"];

function Stepper({ label, value, onChange, step, min = 0, max = 1000, unit }: { label: string; value: string; onChange: (v: string) => void; step: number; min?: number; max?: number; unit?: string }) {
  const bump = (d: number) => { const n = Math.min(max, Math.max(min, (Number(value) || 0) + d)); onChange(String(Math.round(n * 100) / 100)); };
  return (
    <div className="stepper" role="group" aria-label={`Ajuste de ${label.toLowerCase()}`}>
      <span className="muted" style={{ fontSize: ".78rem" }}>{label}</span>
      <div className="row" style={{ flexWrap: "nowrap", gap: "var(--space-2)" }}>
        <Button variant="secondary" size="lg" aria-label={`Menos ${label}`} onClick={() => bump(-step)}>−</Button>
        <Input inputMode="decimal" aria-label={label} className="num stepper-input" value={value} onChange={(e) => onChange(e.target.value.replace(",", "."))} />
        <Button variant="secondary" size="lg" aria-label={`Más ${label}`} onClick={() => bump(step)}>+</Button>
      </div>
      {unit && <span className="muted" style={{ fontSize: ".72rem", textAlign: "center" }}>{unit}</span>}
    </div>
  );
}

function SubstituteModal({ el, logId, onDone, onClose }: { el: ExerciseLog; logId: string; onDone: () => void; onClose: () => void }) {
  const alts = useApi<Exercise[]>(`/exercises/${el.exercise_id}/alternatives`);
  const act = useAction();
  return (
    <Modal title={`Sustituir ${el.exercise_name}`} onClose={onClose}>
      <Loading error={alts.error} loading={alts.loading} />
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      {alts.data?.length === 0 && <p className="muted">No hay alternativas compatibles.</p>}
      <div className="stack" style={{ gap: "var(--space-2)" }}>{alts.data?.map((a) => (
        <Button key={a.id} variant="secondary" disabled={act.busy} onClick={async () => { if (await act.run(() => http.post(`/me/workouts/${logId}/exercises/${el.id}/substitute`, { exercise_id: a.id }))) { onDone(); onClose(); } }}>{a.name}</Button>))}</div>
      <p className="muted" style={{ fontSize: ".8rem" }}>Misma zona muscular, compatible con tu material y limitaciones. Solo antes de registrar series.</p>
    </Modal>
  );
}

function ExerciseCard({ el, logId, onChange, onLogged }: { el: ExerciseLog; logId: string; onChange: () => void; onLogged: (rest: number) => void }) {
  const lastTop = el.last_session ? Math.max(0, ...el.last_session.sets.map((s) => s.weight_kg)) : null;
  const [weight, setWeight] = useState(String(defaultWeight(el.sets, el.suggested_weight_kg, lastTop)));
  const [reps, setReps] = useState(String(el.sets.filter((s) => !s.is_warmup).slice(-1)[0]?.reps ?? el.reps_max));
  const [rir, setRir] = useState<number | null>(el.rir_target);
  const [warm, setWarm] = useState(false);
  const [sub, setSub] = useState(false);
  const [flash, setFlash] = useState<string[]>([]);
  const act = useAction();
  const work = el.sets.filter((s) => !s.is_warmup).length;
  const log = async () => {
    let created: LoggedSet | null = null;
    const ok = await act.run(async () => { created = await http.post<LoggedSet>(`/me/workouts/${logId}/exercises/${el.id}/sets`, { reps: Number(reps), weight_kg: Number(weight) || 0, rir: warm ? null : rir, is_warmup: warm }); });
    if (ok && created) { setFlash((created as LoggedSet).new_records); onLogged(warm ? Math.min(el.rest_seconds, 60) : el.rest_seconds); onChange(); }
  };
  const del = async (s: LoggedSet) => { if (await act.run(() => http.del(`/me/workouts/${logId}/sets/${s.id}`))) onChange(); };
  const done = work >= el.target_sets;
  return (
    <Card>
      <div className="row between">
        <div><h2>{el.exercise_name}</h2><span className="muted">{MUSCLE[el.primary_muscle]} · objetivo <span className="num">{el.target_sets} × {el.reps_min}–{el.reps_max}</span> · RIR {el.rir_target} · descanso {el.rest_seconds}s</span></div>
        <Badge tone={done ? "success" : "info"}>{work}/{el.target_sets}</Badge>
      </div>
      <ProgressBar label={`Series de ${el.exercise_name}`} value={work} max={el.target_sets} />
      {(el.last_session || el.best.est_1rm || el.suggestion_note) && (
        <div className="stack" style={{ gap: "var(--space-1)", margin: "var(--space-3) 0", fontSize: ".85rem" }}>
          {el.last_session && <span className="muted">Última vez ({new Date(el.last_session.on).toLocaleDateString("es-ES")}): {el.last_session.sets.map((s) => `${s.weight_kg}×${s.reps}`).join(" · ")}</span>}
          {el.best.est_1rm && <span className="muted">Mejor 1RM estimado: <span className="num">{kg(el.best.est_1rm)}</span></span>}
          {el.suggestion_note && <Alert tone="success">{el.suggestion_note}{el.suggested_weight_kg ? ` → ${kg(el.suggested_weight_kg)}` : ""}</Alert>}
        </div>)}
      {el.sets.length > 0 && <ol className="setlist">{el.sets.map((s) => (
        <li key={s.id}><span className="num">{s.is_warmup ? "Cal." : `#${s.set_number}`}</span><span className="num">{kg(s.weight_kg)} × {s.reps}</span><span className="muted">{s.rir !== null ? `RIR ${s.rir}` : ""}</span>
          <Button variant="ghost" size="sm" icon="x" aria-label={`Borrar serie ${s.set_number}`} onClick={() => del(s)} /></li>))}</ol>}
      {flash.length > 0 && <Alert tone="success">¡Nueva marca! {flash.map((f) => ({ max_weight: "peso máximo", est_1rm: "1RM estimado", max_reps: "repeticiones máximas" }[f] ?? f)).join(", ")}</Alert>}
      <div className="runner-inputs">
        <Stepper label="Peso" value={weight} onChange={setWeight} step={2.5} unit="kg" />
        <Stepper label="Reps" value={reps} onChange={setReps} step={1} min={1} max={100} />
      </div>
      {!warm && <div className="row" role="group" aria-label="Repeticiones en reserva">
        <span className="muted">RIR</span>{[0, 1, 2, 3, 4].map((n) => <button type="button" key={n} aria-pressed={rir === n} className={`chip${rir === n ? " on" : ""}`} onClick={() => setRir(rir === n ? null : n)}>{n}</button>)}</div>}
      <label className="row"><input type="checkbox" checked={warm} onChange={(e) => setWarm(e.target.checked)} /> Serie de calentamiento</label>
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      <Button size="lg" disabled={act.busy || !Number(reps)} onClick={log}>{act.busy ? "Guardando…" : "Registrar serie"}</Button>
      {el.sets.length === 0 && <Button variant="ghost" size="sm" onClick={() => setSub(true)}>Sustituir ejercicio</Button>}
      {sub && <SubstituteModal el={el} logId={logId} onDone={onChange} onClose={() => setSub(false)} />}
    </Card>
  );
}

function FinishModal({ logId, onDone, onClose }: { logId: string; onDone: (l: WorkoutLogData) => void; onClose: () => void }) {
  const [feeling, setFeeling] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const act = useAction();
  return (
    <Modal title="Terminar sesión" onClose={onClose}>
      <FormLike>
        <div role="group" aria-label="¿Cómo te has sentido?"><p className="muted">¿Cómo te has sentido?</p>
          <div className="row">{FEELING.map((l, i) => <button type="button" key={l} aria-pressed={feeling === i + 1} className={`chip${feeling === i + 1 ? " on" : ""}`} onClick={() => setFeeling(i + 1)}>{l}</button>)}</div></div>
        <Field label="Notas (opcional)"><Input value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} /></Field>
        {act.error && <Alert tone="danger">{act.error}</Alert>}
        <Button size="lg" disabled={act.busy} onClick={async () => { let res: WorkoutLogData | null = null; if (await act.run(async () => { res = await http.post<WorkoutLogData>(`/me/workouts/${logId}/finish`, { feeling, notes: notes || null }); }) && res) onDone(res); }}>Guardar y terminar</Button>
      </FormLike>
    </Modal>
  );
}
const FormLike = ({ children }: { children: React.ReactNode }) => <div className="stack">{children}</div>;

function Summary({ log }: { log: WorkoutLogData }) {
  const nav = useNavigate();
  const [recs, setRecs] = useState(log.recommendations);
  return (
    <>
      <PageHead title="¡Sesión completada!" subtitle={log.session_name} />
      {log.new_records.length > 0 && <Card title="Nuevas marcas"><ul>{log.new_records.map((r) => <li key={r}>{r}</li>)}</ul></Card>}
      <h2>Qué hacer la próxima vez</h2>
      <p className="muted">Son recomendaciones: nada cambia hasta que las aceptes.</p>
      <div className="grid two">{recs.map((r) => <RecommendationCard key={r.id} r={r} canResolve onChange={() => setRecs(recs.filter((x) => x.id !== r.id))} />)}</div>
      <Button size="lg" onClick={() => nav("/training")}>Volver a Entrenar</Button>
    </>
  );
}

export default function WorkoutRunner() {
  const { logId } = useParams();
  const nav = useNavigate();
  const { data, error, loading, reload } = useApi<WorkoutLogData>(`/me/workouts/${logId}`);
  const timer = useCountdown();
  const [finishing, setFinishing] = useState(false);
  const [done, setDone] = useState<WorkoutLogData | null>(null);
  const [now, setNow] = useState(Date.now());
  const act = useAction();
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (done) return <Summary log={done} />;
  const elapsed = data ? Math.max(0, Math.floor((now - new Date(data.started_at).getTime()) / 1000)) : 0;
  const closed = data && data.status !== "in_progress";
  return (
    <>
      <PageHead title={data?.session_name ?? "Sesión"} subtitle={data ? `Tiempo: ${mmss(elapsed)}` : undefined}
        action={data && !closed && <div className="row"><Button variant="ghost" size="sm" onClick={async () => { if (confirm("¿Abandonar la sesión? Se conserva lo registrado, pero no se evaluará.") && await act.run(() => http.post(`/me/workouts/${logId}/abandon`))) nav("/training"); }}>Abandonar</Button><Button onClick={() => setFinishing(true)}>Terminar</Button></div>} />
      <Loading error={error} loading={loading} />
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      {closed && <Alert tone="info">Esta sesión ya está cerrada ({data.status === "completed" ? "completada" : "abandonada"}).</Alert>}
      {timer.running && (
        <div className="rest-bar" role="timer" aria-live="off" aria-label="Descanso">
          <span className="muted">Descanso</span><span className="timer">{mmss(timer.left)}</span>
          <div className="row"><Button variant="secondary" size="sm" onClick={() => timer.add(15)}>+15 s</Button><Button variant="ghost" size="sm" onClick={timer.stop}>Saltar</Button></div>
        </div>)}
      <div className="stack">{data?.exercises.map((el) => <ExerciseCard key={el.id + el.exercise_id} el={el} logId={data.id} onChange={reload} onLogged={timer.start} />)}</div>
      {finishing && <FinishModal logId={logId!} onDone={setDone} onClose={() => setFinishing(false)} />}
    </>
  );
}
