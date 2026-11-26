import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { http, type Exercise, type ExerciseLog, type LoggedSet, type WorkoutLogData } from "../api";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Input, Modal } from "../ui";
import { defaultWeight, kg, mmss, REST_PRESETS, restSecondsFor, useCountdown, useRestPrefs, type RestPrefs } from "../lib";
import { Loading, PageHead, useAction } from "./common";
import { RecommendationCard } from "./Progress";
import { MUSCLE } from "./labels";

const FEELING = ["Fatal", "Mal", "Normal", "Bien", "Genial"];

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

type Draft = { key: number; weight: string; reps: string; rir: number; warm: boolean };

/** Tabla de series compacta (como Hevy/Symmetry): cada fila se rellena y se confirma con ✓. Tocar el nº de serie la marca como calentamiento. */
function ExerciseCard({ el, logId, onChange, onLogged }: { el: ExerciseLog; logId: string; onChange: () => void; onLogged: (el: ExerciseLog, warm: boolean) => void }) {
  const lastTop = el.last_session ? Math.max(0, ...el.last_session.sets.map((s) => s.weight_kg)) : null;
  const workDone = el.sets.filter((s) => !s.is_warmup).length;
  const prevWork = (el.last_session?.sets ?? []);
  const startWeight = String(defaultWeight(el.sets, el.suggested_weight_kg, lastTop));
  const lastReps = el.sets.filter((s) => !s.is_warmup).slice(-1)[0]?.reps;
  const mk = (key: number, i: number): Draft => ({ key, weight: startWeight, reps: String(lastReps ?? prevWork[i]?.reps ?? el.reps_max), rir: el.rir_target, warm: false });
  const [drafts, setDrafts] = useState<Draft[]>(() => Array.from({ length: Math.max(0, el.target_sets - workDone) }, (_, i) => mk(i, workDone + i)));
  const [nextKey, setNextKey] = useState(100);
  const [sub, setSub] = useState(false);
  const [flash, setFlash] = useState<string[]>([]);
  const act = useAction();
  const work = workDone;
  const done = work >= el.target_sets;
  const patch = (key: number, p: Partial<Draft>) => setDrafts((d) => d.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const add = () => { const last = drafts[drafts.length - 1]; setDrafts([...drafts, { ...(last ?? mk(0, el.sets.length)), key: nextKey }]); setNextKey(nextKey + 1); };
  const log = async (d: Draft) => {
    let created: LoggedSet | null = null;
    const ok = await act.run(async () => { created = await http.post<LoggedSet>(`/me/workouts/${logId}/exercises/${el.id}/sets`, { reps: Number(d.reps), weight_kg: Number(d.weight) || 0, rir: d.warm ? null : d.rir, is_warmup: d.warm }); });
    if (ok && created) {
      setDrafts((all) => all.filter((x) => x.key !== d.key));
      setFlash((created as LoggedSet).new_records);
      onLogged(el, d.warm);
      onChange();
    }
  };
  const del = async (s: LoggedSet) => { if (await act.run(() => http.del(`/me/workouts/${logId}/sets/${s.id}`))) onChange(); };
  const prevOf = (i: number) => { const p = prevWork[i]; return p ? `${p.weight_kg}×${p.reps}` : "—"; };
  let workIdx = 0;
  return (
    <Card>
      <div className="row between ex-head">
        <div style={{ minWidth: 0 }}><h3 className="ex-name">{el.exercise_name}</h3><span className="muted ex-meta">{MUSCLE[el.primary_muscle]} · <span className="num">{el.target_sets} × {el.reps_min}–{el.reps_max}</span> · RIR {el.rir_target} · {el.rest_seconds}s</span></div>
        <Badge tone={done ? "success" : "info"}>{work}/{el.target_sets}</Badge>
      </div>
      {(el.best.est_1rm || el.suggestion_note) && (
        <p className="muted ex-note">{el.best.est_1rm ? <>1RM est. <span className="num">{kg(el.best.est_1rm)}</span></> : null}{el.best.est_1rm && el.suggestion_note ? " · " : ""}{el.suggestion_note}{el.suggestion_note && el.suggested_weight_kg ? ` → ${kg(el.suggested_weight_kg)}` : ""}</p>)}
      {flash.length > 0 && <Alert tone="success">¡Nueva marca! {flash.map((f) => ({ max_weight: "peso máximo", est_1rm: "1RM estimado", max_reps: "repeticiones máximas" }[f] ?? f)).join(", ")}</Alert>}
      <div className="set-table" role="table" aria-label={`Series de ${el.exercise_name}`}>
        <div className="set-row set-head" role="row"><span role="columnheader">Serie</span><span role="columnheader">Anterior</span><span role="columnheader">Kg</span><span role="columnheader">Reps</span><span role="columnheader">RIR</span><span role="columnheader" aria-label="Hecha" /></div>
        {el.sets.map((s) => { const i = s.is_warmup ? -1 : workIdx++; return (
          <div className="set-row done" role="row" key={s.id}>
            <span className={`set-no${s.is_warmup ? " warm" : ""}`}>{s.is_warmup ? "C" : s.set_number}</span>
            <span className="muted num">{s.is_warmup ? "" : prevOf(i)}</span>
            <span className="num">{s.weight_kg}</span><span className="num">{s.reps}</span><span className="num muted">{s.rir ?? ""}</span>
            <button type="button" className="set-check on" aria-label={`Deshacer serie ${s.set_number}`} title="Tocar para deshacer" onClick={() => del(s)}>✓</button>
          </div>); })}
        {drafts.map((d, k) => { const n = el.sets.length + k + 1; const i = d.warm ? -1 : workIdx + drafts.slice(0, k).filter((x) => !x.warm).length; return (
          <div className="set-row" role="row" key={d.key}>
            <button type="button" className={`set-no${d.warm ? " warm" : ""}`} aria-pressed={d.warm} aria-label={`Serie ${n}: ${d.warm ? "calentamiento" : "normal"}`} title="Tocar para marcar como calentamiento" onClick={() => patch(d.key, { warm: !d.warm })}>{d.warm ? "C" : n}</button>
            <span className="muted num">{d.warm ? "" : prevOf(i)}</span>
            <input className="set-input num" inputMode="decimal" aria-label={`Peso serie ${n}`} value={d.weight} onChange={(e) => patch(d.key, { weight: e.target.value.replace(",", ".") })} />
            <input className="set-input num" inputMode="numeric" aria-label={`Repeticiones serie ${n}`} value={d.reps} onChange={(e) => patch(d.key, { reps: e.target.value.replace(/\D/g, "") })} />
            {d.warm ? <span /> : <select className="set-input set-rir" aria-label={`RIR serie ${n}`} value={d.rir} onChange={(e) => patch(d.key, { rir: Number(e.target.value) })}>{[0, 1, 2, 3, 4].map((r) => <option key={r} value={r}>{r}</option>)}</select>}
            <button type="button" className="set-check" aria-label={`Registrar serie ${n}`} disabled={act.busy || !Number(d.reps)} onClick={() => log(d)}>✓</button>
          </div>); })}
      </div>
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      <div className="row ex-actions">
        <Button variant="ghost" size="sm" icon="plus" onClick={add}>Añadir serie</Button>
        {el.sets.length === 0 && <Button variant="ghost" size="sm" onClick={() => setSub(true)}>Sustituir ejercicio</Button>}
      </div>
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

function RestSettings({ prefs, onChange }: { prefs: RestPrefs; onChange: (p: RestPrefs) => void }) {
  const [open, setOpen] = useState(false);
  const label = prefs.auto
    ? (prefs.fixedSeconds ? `Descanso automático: ${mmss(prefs.fixedSeconds)}` : "Descanso automático: el de cada ejercicio")
    : "Descanso manual";
  return (
    <div className="stack" style={{ gap: "var(--space-2)" }}>
      <div>
        <Button variant="ghost" size="sm" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Configurar descanso">
          {label}
        </Button>
      </div>
      {open && (
        <div className="row" role="group" aria-label="Opciones de descanso" style={{ flexWrap: "wrap", gap: "var(--space-2)" }}>
          <button type="button" className={`chip${prefs.auto ? " on" : ""}`} aria-pressed={prefs.auto} onClick={() => onChange({ ...prefs, auto: !prefs.auto })}>
            Automático
          </button>
          {[null, ...REST_PRESETS].map((sec) => (
            <button
              key={String(sec)}
              type="button"
              className={`chip${prefs.fixedSeconds === sec ? " on" : ""}`}
              aria-pressed={prefs.fixedSeconds === sec}
              onClick={() => onChange({ ...prefs, fixedSeconds: sec })}
            >
              {sec ? mmss(sec) : "Del ejercicio"}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function WorkoutRunner() {
  const { logId } = useParams();
  const nav = useNavigate();
  const { data, error, loading, reload } = useApi<WorkoutLogData>(`/me/workouts/${logId}`);
  const timer = useCountdown();
  const { prefs, update: updatePrefs } = useRestPrefs();
  const [finishing, setFinishing] = useState(false);
  const [done, setDone] = useState<WorkoutLogData | null>(null);
  const [now, setNow] = useState(Date.now());
  const act = useAction();
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (done) return <Summary log={done} />;
  const elapsed = data ? Math.max(0, Math.floor((now - new Date(data.started_at).getTime()) / 1000)) : 0;
  const closed = data && data.status !== "in_progress";
  const onLogged = (el: ExerciseLog, warm: boolean) => {
    if (prefs.auto) timer.start(restSecondsFor(el.rest_seconds, warm, prefs));
  };
  return (
    <>
      <PageHead title={data?.session_name ?? "Sesión"} subtitle={data ? `Tiempo: ${mmss(elapsed)}` : undefined}
        action={data && !closed && <div className="row"><Button variant="ghost" size="sm" onClick={async () => { if (confirm("¿Abandonar la sesión? Se conserva lo registrado, pero no se evaluará.") && await act.run(() => http.post(`/me/workouts/${logId}/abandon`))) nav("/training"); }}>Abandonar</Button><Button size="sm" onClick={() => setFinishing(true)}>Terminar</Button></div>} />
      <Loading error={error} loading={loading} />
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      {closed && <Alert tone="info">Esta sesión ya está cerrada ({data.status === "completed" ? "completada" : "abandonada"}).</Alert>}
      {timer.running && (
        <div className="rest-bar" role="timer" aria-live="off" aria-label="Descanso">
          <span className="muted">Descanso</span><span className="timer">{mmss(timer.left)}</span>
          <div className="row"><Button variant="secondary" size="sm" onClick={() => timer.add(-15)}>−15 s</Button><Button variant="secondary" size="sm" onClick={() => timer.add(30)}>+30 s</Button><Button variant="ghost" size="sm" onClick={timer.stop}>Saltar</Button></div>
        </div>)}
      {!closed && <RestSettings prefs={prefs} onChange={updatePrefs} />}
      <div className="stack">{data?.exercises.map((el) => <ExerciseCard key={el.id + el.exercise_id} el={el} logId={data.id} onChange={reload} onLogged={onLogged} />)}</div>
      {finishing && <FinishModal logId={logId!} onDone={setDone} onClose={() => setFinishing(false)} />}
    </>
  );
}
