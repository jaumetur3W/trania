import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { http, type Exercise, type ExerciseLog, type LoggedSet, type WorkoutLogData } from "../api";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Icon, Input, Modal, ProgressBar } from "../ui";
import { kg, mmss, REST_PRESETS, restSecondsFor, useCountdown, useRestPrefs, type RestPrefs } from "../lib";
import { buildRows, extraAfterRemove, parseDraft, pendingDraft, type Draft, type LoadHint, type TableRow } from "../setTable";
import { Loading, PageHead, useAction } from "./common";
import { CardioSection, WarmupSection } from "./SessionExtras";
import { RecommendationCard } from "./Progress";
import { MUSCLE_LABEL, label } from "./labels";
import { ExerciseHelp } from "./ExerciseHelp";
import { ExerciseThumb } from "../exercises/ExerciseThumb";
import { durationLabel, FEELING, summarize } from "../summary";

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

interface RowProps {
  row: TableRow; defaults: Draft; busy: boolean; invalid: boolean;
  /** Fila pendiente: registra la serie. Fila hecha: guarda la corrección. Devuelve si se guardó. */
  onCommit: (row: TableRow, draft: Draft) => Promise<boolean>;
  onUndo: (row: TableRow) => void;
  /** Quita la fila de la tabla; si la serie estaba hecha, también la borra. Devuelve si se quitó. */
  onRemove: (row: TableRow) => Promise<boolean>;
}

/** Una fila de la tabla: SERIE · ANTERIOR · KG · REPS · RIR · ✓ · eliminar. Lo escrito se conserva aunque cambien los valores por defecto. */
function SetRow({ row, defaults, busy, invalid, onCommit, onUndo, onRemove }: RowProps) {
  const [touched, setTouched] = useState<Partial<Draft>>({});
  const logged = row.kind === "logged";
  const what = row.warmup ? "calentamiento" : `serie ${row.label}`;
  const value = (f: keyof Draft) => touched[f] ?? defaults[f];
  const draft = (): Draft => ({ weight: value("weight"), reps: value("reps"), rir: value("rir") });
  const edit = (f: keyof Draft, v: string) => setTouched((t) => ({ ...t, [f]: f === "weight" ? v.replace(",", ".") : v }));
  const submit = async () => { if (await onCommit(row, draft())) setTouched({}); };
  // En las series ya hechas, lo escrito se guarda al salir del campo
  const saveEdit = () => { if (logged && Object.keys(touched).length) void submit(); };
  const field = (f: keyof Draft, label: string, mode: "decimal" | "numeric") => (
    <input className="num settable-input" inputMode={mode} aria-label={`${label} ${what}`} aria-invalid={invalid || undefined} value={value(f)}
      disabled={f === "rir" && row.warmup} placeholder={f === "rir" && row.warmup ? "—" : undefined}
      onChange={(e) => edit(f, e.target.value)} onBlur={saveEdit}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (logged) (e.target as HTMLInputElement).blur(); else void submit(); } }} />
  );
  return (
    <div className={`settable-row${logged ? " done" : ""}${row.warmup ? " warm" : ""}`} role="group" aria-label={logged ? `${what} ${row.warmup ? "hecho" : "hecha"}` : `${what} pendiente`}>
      <span className="settable-n num" title={row.warmup ? "Calentamiento" : undefined}>{row.label}</span>
      <span className="settable-prev muted num">{row.previous ?? "—"}</span>
      {field("weight", "Peso", "decimal")}
      {field("reps", "Repeticiones", "numeric")}
      {field("rir", "RIR", "numeric")}
      <button type="button" className={`settable-check${logged ? " on" : ""}`} aria-pressed={logged} disabled={busy}
        aria-label={logged ? `Deshacer ${what}` : `Registrar ${what}`} onClick={() => (logged ? onUndo(row) : void submit())}>
        <Icon name="check" size={18} />
      </button>
      <button type="button" className="settable-remove" disabled={busy} aria-label={`Eliminar ${what}`} title="Eliminar serie"
        // que el campo con el foco no guarde la corrección de una serie que se va a borrar
        onMouseDown={(e) => e.preventDefault()}
        // las filas se identifican por posición: lo escrito aquí no debe pasar a la que ocupe su sitio
        onClick={async () => { if (await onRemove(row)) setTouched({}); }}>
        <Icon name="trash" size={16} />
      </button>
    </div>
  );
}

function ExerciseCard({ el, index, logId, onChange, onLogged }: { el: ExerciseLog; index: number; logId: string; onChange: () => void; onLogged: (el: ExerciseLog, warm: boolean, rir?: number | null) => void }) {
  const [extra, setExtra] = useState(0);            // series de trabajo añadidas por encima del objetivo
  const [pendingWarm, setPendingWarm] = useState(0);  // filas de calentamiento añadidas y aún sin registrar
  const [hint, setHint] = useState<LoadHint | null>(null);       // «has llegado al objetivo → prueba más peso» (a la espera)
  const [applied, setApplied] = useState<LoadHint | null>(null); // la subida aceptada: manda en los valores de las filas pendientes
  const [badRow, setBadRow] = useState<string | null>(null);
  const [sub, setSub] = useState(false);
  const [flash, setFlash] = useState<string[]>([]);
  const act = useAction();
  const work = el.sets.filter((s) => !s.is_warmup).length;
  const rows = buildRows(el, extra, pendingWarm);
  const done = work >= el.target_sets;

  const commit = async (row: TableRow, d: Draft): Promise<boolean> => {
    const body = parseDraft(d, row.warmup);
    if (!body) { setBadRow(row.key); return false; }
    setBadRow(null);
    if (row.kind === "logged") return act.run(async () => { await http.patch(`/me/workouts/${logId}/sets/${row.set!.id}`, body); onChange(); });
    let created: LoggedSet | null = null;
    const ok = await act.run(async () => { created = await http.post<LoggedSet>(`/me/workouts/${logId}/exercises/${el.id}/sets`, body); });
    if (!ok || !created) return false;
    const c = created as LoggedSet;
    setFlash(c.new_records);
    setApplied(null);
    setHint(c.next_load_hint ?? null);
    if (row.warmup) setPendingWarm((n) => Math.max(0, n - 1));
    else if (work >= el.target_sets) setExtra((n) => Math.max(0, n - 1));
    onLogged(el, row.warmup, c.rir);
    onChange();
    return true;
  };
  const undo = async (row: TableRow) => { if (await act.run(() => http.del(`/me/workouts/${logId}/sets/${row.set!.id}`))) { setHint(null); onChange(); } };
  const remove = async (row: TableRow): Promise<boolean> => {
    if (row.kind === "logged") {
      if (!(await act.run(() => http.del(`/me/workouts/${logId}/sets/${row.set!.id}`)))) return false;
      setHint(null);
      onChange();
    }
    setBadRow(null);
    if (row.warmup) { if (row.kind === "pending") setPendingWarm((n) => Math.max(0, n - 1)); }
    else setExtra((n) => extraAfterRemove(el, row, n));
    return true;
  };

  return (
    <Card className={`exercise-card${done ? " done" : ""}`}>
      <div className="ex-head">
        <ExerciseThumb id={el.exercise_id} muscle={el.primary_muscle} done={done} fallback={<span className="ex-index" aria-hidden="true">{done ? <Icon name="check" size={16} /> : index}</span>} />
        <div className="ex-title">
          <h2>{el.exercise_name}</h2>
          <div className="ex-meta">
            <span className="ex-chip">{label(MUSCLE_LABEL, el.primary_muscle)}</span>
            <span>objetivo <b className="num">{el.target_sets} × {el.reps_min}–{el.reps_max}</b></span>
            <span>RIR {el.rir_target}</span>
            <span>descanso {el.rest_seconds}s</span>
          </div>
        </div>
        <Badge tone={done ? "success" : "info"}>{work}/{el.target_sets}</Badge>
      </div>
      <ProgressBar label={`Series de ${el.exercise_name}`} value={work} max={el.target_sets} />
      {el.last_session && <p className="muted" style={{ margin: "var(--space-2) 0 0", fontSize: ".82rem" }}>Última vez ({new Date(`${el.last_session.on}T12:00:00`).toLocaleDateString("es-ES", { day: "numeric", month: "short" })}): <span className="num">{el.last_session.sets.map((s) => `${kg(s.weight_kg)} × ${s.reps}`).join(" · ")}</span></p>}
      <ExerciseHelp
        name={el.exercise_name}
        ctx={{ role: el.role ?? null, sets: el.target_sets, reps_min: el.reps_min, reps_max: el.reps_max, rest_seconds: el.rest_seconds, rir_target: el.rir_target,
          justification: el.justification, last: el.last_session, suggested_weight_kg: el.suggested_weight_kg, suggestion_note: el.suggestion_note }}
      />
      {(el.best.est_1rm || el.suggestion_note) && (
        <div className="stack" style={{ gap: "var(--space-1)", margin: "var(--space-3) 0", fontSize: ".85rem" }}>
          {el.best.est_1rm && <span className="muted">Mejor 1RM estimado: <span className="num">{kg(el.best.est_1rm)}</span></span>}
          {el.suggestion_note && <Alert tone="success">{el.suggestion_note}{el.suggested_weight_kg ? ` → ${kg(el.suggested_weight_kg)}` : ""}</Alert>}
        </div>)}
      <div className="settable" role="group" aria-label={`Series de ${el.exercise_name}`}>
        <div className="settable-head" aria-hidden="true"><span>#</span><span>Anterior</span><span>Kg</span><span>Reps</span><span>RIR</span><span /><span /></div>
        {rows.map((row) => (
          <SetRow key={row.key} row={row} busy={act.busy} invalid={badRow === row.key} onCommit={commit} onUndo={undo} onRemove={remove}
            defaults={row.kind === "logged" ? { weight: String(row.set!.weight_kg), reps: String(row.set!.reps), rir: row.set!.rir === null ? "" : String(row.set!.rir) } : pendingDraft(el, row, applied)} />))}
      </div>
      {hint && (
        <Alert tone="success">
          <div className="stack" style={{ gap: "var(--space-2)" }}>
            <span><strong>¡Objetivo alcanzado!</strong> {hint.message}</span>
            <div className="row">
              <Button size="sm" onClick={() => { setApplied(hint); setHint(null); }}>Subir a {kg(hint.to_kg)}</Button>
              <Button size="sm" variant="ghost" onClick={() => setHint(null)}>Ahora no</Button>
            </div>
          </div>
        </Alert>)}
      {applied && <p className="muted" style={{ fontSize: ".85rem" }}>Las próximas series están a {kg(applied.to_kg)} · {applied.reps_min}–{applied.reps_max} reps.</p>}
      {flash.length > 0 && <Alert tone="success">¡Nueva marca! {flash.map((f) => ({ max_weight: "peso máximo", est_1rm: "1RM estimado", max_reps: "repeticiones máximas" }[f] ?? f)).join(", ")}</Alert>}
      {badRow && <Alert tone="danger">Revisa los valores: peso de 0 a 1000 kg, 1 a 100 repeticiones y RIR de 0 a 10.</Alert>}
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      <div className="row ex-actions">
        <Button variant="secondary" size="sm" icon="plus" onClick={() => setExtra((n) => n + 1)}>Añadir serie</Button>
        <Button variant="ghost" size="sm" icon="plus" onClick={() => setPendingWarm((n) => n + 1)}>Calentamiento</Button>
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
  const sum = summarize(log);
  const date = new Date(log.finished_at ?? log.started_at).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
  const stats = [
    { label: "Duración", value: durationLabel(sum.seconds), icon: "clock" as const },
    { label: "Volumen", value: `${sum.volume.toLocaleString("es-ES")} kg`, icon: "dumbbell" as const },
    { label: "Series", value: String(sum.sets), icon: "check" as const },
    { label: "Repeticiones", value: String(sum.reps), icon: "activity" as const },
  ];
  return (
    <div className="summary">
      <section className="summary-hero">
        <span className="eyebrow">{log.session_name}</span>
        <h1>¡Sesión completada!</h1>
        <p className="muted" style={{ margin: 0 }}>{date}{log.feeling ? ` · Te has sentido ${FEELING[log.feeling - 1]?.toLowerCase()}` : ""}</p>
        <div className="summary-stats">
          {stats.map((x) => (
            <div key={x.label} className="sum-stat"><span className="sum-label"><Icon name={x.icon} size={14} />{x.label}</span><b className="num">{x.value}</b></div>
          ))}
        </div>
        <div className="summary-bar">
          <ProgressBar label="Series completadas" value={sum.completion} max={100} />
          <span className="num">{sum.completion}% del plan</span>
        </div>
      </section>

      {log.new_records.length > 0 && (
        <Card className="summary-prs" title={<><Icon name="trophy" size={20} /> {log.new_records.length === 1 ? "Nueva marca personal" : `${log.new_records.length} marcas personales`}</>}>
          <ul>{log.new_records.map((r) => <li key={r}>{r}</li>)}</ul>
        </Card>
      )}

      {sum.exercises.length > 0 && (
        <Card title="Ejercicio a ejercicio">
          <ul className="sum-list">
            {sum.exercises.map((e) => (
              <li key={e.id} className="sum-ex">
                <ExerciseThumb id={log.exercises.find((x) => x.id === e.id)?.exercise_id ?? ""} muscle={e.muscle} size="sm" />
                <div className="sum-ex-body">
                  <div className="row between" style={{ gap: "var(--space-2)" }}>
                    <strong>{e.name}</strong>
                    <Badge tone={e.complete ? "success" : "warning"}>{e.done}/{e.target} series</Badge>
                  </div>
                  <span className="muted">
                    {label(MUSCLE_LABEL, e.muscle)} · mejor serie <span className="num" style={{ color: "var(--color-text-primary)" }}>{e.top ? `${kg(e.top.weight_kg)} × ${e.top.reps}` : "—"}</span> · {e.volume.toLocaleString("es-ES")} kg
                  </span>
                  {e.deltaKg !== null && e.deltaKg !== 0 && (
                    <span className={`sum-delta ${e.deltaKg > 0 ? "up" : "down"}`}>{e.deltaKg > 0 ? "▲" : "▼"} {Math.abs(e.deltaKg)} kg respecto a la última vez</span>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {sum.skipped.length > 0 && <p className="muted" style={{ margin: "var(--space-3) 0 0", fontSize: ".85rem" }}>Sin registrar: {sum.skipped.join(", ")}.</p>}
        </Card>
      )}

      {recs.length > 0 && (
        <>
          <h2>Qué hacer la próxima vez</h2>
          <p className="muted" style={{ margin: 0 }}>Son recomendaciones: nada cambia hasta que las aceptes.</p>
          <div className="grid two">{recs.map((r) => <RecommendationCard key={r.id} r={r} canResolve onChange={() => setRecs(recs.filter((x) => x.id !== r.id))} />)}</div>
        </>
      )}
      {recs.length === 0 && <p className="muted" style={{ margin: 0 }}>Son recomendaciones: nada cambia hasta que las aceptes.</p>}
      <div className="row" style={{ gap: "var(--space-3)" }}>
        <Button size="lg" onClick={() => nav("/training")}>Volver a Entrenar</Button>
        <Button size="lg" variant="secondary" onClick={() => nav("/progress")}>Ver mi progreso</Button>
      </div>
    </div>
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
        <Button variant="secondary" size="sm" icon="clock" className="rest-pref" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Configurar descanso">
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
  // Progreso global: series de trabajo hechas (sin pasarse del objetivo) sobre las del plan
  const totalSets = data?.exercises.reduce((n, e) => n + e.target_sets, 0) ?? 0;
  const doneSets = data?.exercises.reduce((n, e) => n + Math.min(e.target_sets, e.sets.filter((x) => !x.is_warmup).length), 0) ?? 0;
  const onLogged = (el: ExerciseLog, warm: boolean, rir?: number | null) => {
    if (prefs.auto) timer.start(restSecondsFor(el.rest_seconds, warm, prefs, rir));
  };
  return (
    <>
      <header className="runner-head">
        <div className="runner-top">
          <div className="runner-title">
            <h1>{data?.session_name ?? "Sesión"}</h1>
            {data && <span className="runner-time" aria-label={`Tiempo: ${mmss(elapsed)}`}><Icon name="clock" size={14} /><span className="num">{mmss(elapsed)}</span></span>}
          </div>
          {data && !closed && (
            <div className="runner-actions">
              <Button variant="ghost" size="sm" onClick={async () => { if (confirm("¿Abandonar la sesión? Se conserva lo registrado, pero no se evaluará.") && await act.run(() => http.post(`/me/workouts/${logId}/abandon`))) nav("/training"); }}>Abandonar</Button>
              <Button size="sm" icon="check" onClick={() => setFinishing(true)}>Terminar</Button>
            </div>
          )}
        </div>
        {data && totalSets > 0 && (
          <div className="runner-progress">
            <ProgressBar label="Progreso de la sesión" value={doneSets} max={totalSets} />
            <span className="num">{doneSets}/{totalSets} series</span>
          </div>
        )}
      </header>
      {/* solo en la primera carga: al recargar tras cada serie, un «Cargando…» movería toda la pantalla */}
      <Loading error={error} loading={loading && !data} />
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      {closed && <Alert tone="info">Esta sesión ya está cerrada ({data.status === "completed" ? "completada" : "abandonada"}).</Alert>}
      {/* mismo hueco con y sin descanso: empezar o acabar el contador no desplaza las tarjetas */}
      {!closed && (
        <div className={`rest-slot${timer.running ? " running" : ""}`}>
          {timer.running ? (
            <div className="rest-bar" role="timer" aria-live="off" aria-label="Descanso">
              <span className="muted">Descanso</span><span className="timer">{mmss(timer.left)}</span>
              <div className="row"><Button variant="secondary" size="sm" onClick={() => timer.add(-15)}>−15 s</Button><Button variant="secondary" size="sm" onClick={() => timer.add(30)}>+30 s</Button><Button variant="ghost" size="sm" onClick={timer.stop}>Saltar</Button></div>
            </div>
          ) : <RestSettings prefs={prefs} onChange={updatePrefs} />}
        </div>)}
      <div className="stack workout runner">
        <WarmupSection items={data?.warmup} />
        {data?.exercises.map((el, i) => <ExerciseCard key={el.id + el.exercise_id} index={i + 1} el={el} logId={data.id} onChange={reload} onLogged={onLogged} />)}
        <CardioSection cardio={data?.cardio} />
      </div>
      {finishing && <FinishModal logId={logId!} onDone={setDone} onClose={() => setFinishing(false)} />}
    </>
  );
}
