import { useState, useEffect, useRef } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  api,
  http,
  type AutoregulatedSession,
  type RoutineExplanation,
  type Member,
  type MesocyclePlan,
  type PlanSession,
  type PlanSummary,
  type SportProfile,
  type WorkoutLogData,
  type WorkoutSummary,
  type WorkoutPlan,
} from "../api";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Icon, Input, Modal, ProgressBar, SegmentedNav, Select, Skeleton, SkeletonLines, StatCard, Textarea, WorkoutCard, type SegmentItem } from "../ui";
import { FormBody, Loading, PageHead, dateFmt, useAction } from "./common";
import { EQUIPMENT, GOALS, JOINTS, LEVELS, MUSCLE_LABEL, ROLE, label } from "./labels";
import { ProgressPanel } from "./Progress";
import { WEEKDAYS, doneThisWeek, pickBadge, pickHomeSession, weekdayIndex } from "../schedule";
import { EditSessionModal } from "./EditSession";
import { ExerciseHelp } from "./ExerciseHelp";
import { ExerciseThumb } from "../exercises/ExerciseThumb";
import { CardioSection, WarmupSection } from "./SessionExtras";
import { MemberClasses } from "./MemberViews";
import { ExerciseCatalogView } from "./Exercises";

/** Formulario del perfil deportivo. `base` = "/members/{id}" (personal) o "/me" (socio). */
export function ProfileForm({ base, profile, onSaved }: { base: string; profile: SportProfile | null; onSaved: () => void }) {
  const [f, setF] = useState({
    goal: profile?.goal ?? "hypertrophy", experience_level: profile?.experience_level ?? "beginner",
    days_per_week: String(profile?.days_per_week ?? 3), session_minutes: String(profile?.session_minutes ?? 60),
    equipment: profile?.equipment ?? Object.keys(EQUIPMENT), limitations: profile?.limitations ?? [],
    limitations_note: profile?.limitations_note ?? "", height_cm: profile?.height_cm?.toString() ?? "", weight_kg: profile?.weight_kg?.toString() ?? "",
    sports_history: profile?.sports_history ?? "", consent: Boolean(profile),
  });
  const { run, busy, error } = useAction();
  const toggle = (key: "equipment" | "limitations", v: string) => setF({ ...f, [key]: f[key].includes(v) ? f[key].filter((x) => x !== v) : [...f[key], v] });
  const submit = async () => {
    const body = {
      goal: f.goal, experience_level: f.experience_level, days_per_week: Number(f.days_per_week), session_minutes: Number(f.session_minutes),
      equipment: f.equipment, limitations: f.limitations, limitations_note: f.limitations_note || null,
      height_cm: f.height_cm ? Number(f.height_cm) : null, weight_kg: f.weight_kg ? Number(f.weight_kg) : null,
      sports_history: f.sports_history || null, health_data_consent: f.consent,
    };
    if (await run(() => http.put(`${base}/sport-profile`, body))) onSaved();
  };
  const chips = (key: "equipment" | "limitations", labels: Record<string, string>) => (
    <div className="row">{Object.entries(labels).map(([k, v]) => (
      <label key={k} className={`badge ${f[key].includes(k) ? "primary" : ""}`} style={{ cursor: "pointer" }}>
        <input type="checkbox" className="sr-only" checked={f[key].includes(k)} onChange={() => toggle(key, k)} />{v}
      </label>))}</div>
  );
  return (
    <FormBody onSubmit={submit} busy={busy} error={error} submitLabel="Guardar perfil">
      <div className="grid two" style={{ gap: "var(--space-3)" }}>
        <Field label="Objetivo"><Select value={f.goal} onChange={(e) => setF({ ...f, goal: e.target.value })}>{Object.entries(GOALS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Experiencia"><Select value={f.experience_level} onChange={(e) => setF({ ...f, experience_level: e.target.value })}>{Object.entries(LEVELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Días por semana"><Input type="number" min="1" max="7" required value={f.days_per_week} onChange={(e) => setF({ ...f, days_per_week: e.target.value })} /></Field>
        <Field label="Minutos por sesión"><Input type="number" min="15" max="240" required value={f.session_minutes} onChange={(e) => setF({ ...f, session_minutes: e.target.value })} /></Field>
        <Field label="Altura (cm)"><Input type="number" min="80" max="250" step="0.1" value={f.height_cm} onChange={(e) => setF({ ...f, height_cm: e.target.value })} /></Field>
        <Field label="Peso (kg)"><Input type="number" min="25" max="400" step="0.1" value={f.weight_kg} onChange={(e) => setF({ ...f, weight_kg: e.target.value })} /></Field>
      </div>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}><legend className="muted" style={{ fontSize: ".85rem", marginBottom: 6 }}>Material disponible</legend>{chips("equipment", EQUIPMENT)}</fieldset>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}><legend className="muted" style={{ fontSize: ".85rem", marginBottom: 6 }}>Zonas con molestias o limitaciones (se evitarán ejercicios que las carguen)</legend>{chips("limitations", JOINTS)}</fieldset>
      <Field label="Notas sobre limitaciones (TranIA lee rodilla, hombro, lumbar, codo, muñeca, cadera, cuello…)"><Input maxLength={500} value={f.limitations_note} onChange={(e) => setF({ ...f, limitations_note: e.target.value })} /></Field>
      <Field label="Historial deportivo"><Textarea value={f.sports_history} onChange={(e) => setF({ ...f, sports_history: e.target.value })} /></Field>
      <label className="row"><input type="checkbox" required checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} />
        <span>Consiento el tratamiento de mis datos de salud (peso, altura, limitaciones) para personalizar mi entrenamiento.</span></label>
      <Alert tone="info">Las rutinas son orientativas y no sustituyen a un profesional sanitario. TranIA no realiza diagnósticos.</Alert>
    </FormBody>
  );
}

function MesocycleModal({ planId, onClose }: { planId: string; onClose: () => void }) {
  const { data, loading, error } = useApi<MesocyclePlan>(`/workout-plans/${planId}/mesocycle?weeks=5`);
  const [selectedWeek, setSelectedWeek] = useState(0);

  const phaseTone = {
    intro: "neutral",
    accumulation: "info",
    intensification: "warning",
    deload: "success",
  } as const;

  return (
    <Modal title="Periodización estructurada en bloques (Mesociclo 5 semanas)" onClose={onClose}>
      <Loading error={error} loading={loading} />
      {data && (
        <div className="stack" style={{ gap: "var(--space-4)" }}>
          <p className="muted" style={{ margin: 0, fontSize: "0.9rem" }}>
            Planificación basada en progresión ondulatoria: sobrecarga progresiva, pico de intensidad y semana de descarga activa para disipar la fatiga articular.
          </p>

          <div className="row" style={{ gap: "var(--space-2)", overflowX: "auto", paddingBottom: 4 }}>
            {data.weeks.map((w, idx) => (
              <Button
                key={w.week_number}
                size="sm"
                variant={selectedWeek === idx ? "primary" : "secondary"}
                onClick={() => setSelectedWeek(idx)}
              >
                Semana {w.week_number}
              </Button>
            ))}
          </div>

          {data.weeks[selectedWeek] && (
            <Card title={data.weeks[selectedWeek].phase_title}>
              <div className="row between" style={{ marginBottom: "var(--space-3)", flexWrap: "wrap", gap: "var(--space-2)" }}>
                <Badge tone={phaseTone[data.weeks[selectedWeek].phase_name]}>
                  Fase: {data.weeks[selectedWeek].phase_name.toUpperCase()}
                </Badge>
                <span className="muted" style={{ fontSize: "0.85rem" }}>
                  Volumen relativo: <strong>{Math.round(data.weeks[selectedWeek].volume_factor * 100)}%</strong> ·
                  Ajuste RIR: <strong>{data.weeks[selectedWeek].rir_target_offset > 0 ? `+${data.weeks[selectedWeek].rir_target_offset}` : data.weeks[selectedWeek].rir_target_offset}</strong>
                </span>
              </div>

              <div style={{ marginBottom: "var(--space-3)" }}>
                <strong style={{ fontSize: "0.85rem", textTransform: "uppercase", letterSpacing: "0.05em" }} className="muted">
                  Objetivos de la semana
                </strong>
                <ul style={{ margin: "6px 0 0 0", paddingLeft: "1.2rem", display: "grid", gap: "var(--space-1)" }}>
                  {data.weeks[selectedWeek].objectives.map((obj, i) => (
                    <li key={i} style={{ fontSize: "0.9rem" }}>{obj}</li>
                  ))}
                </ul>
              </div>

              <div className="stack" style={{ gap: "var(--space-2)" }}>
                <strong style={{ fontSize: "0.85rem", textTransform: "uppercase", letterSpacing: "0.05em" }} className="muted">
                  Sesiones adaptadas para esta fase
                </strong>
                {data.weeks[selectedWeek].sessions.map((sess, sIdx) => (
                  <div
                    key={sIdx}
                    style={{
                      padding: "10px 14px",
                      borderRadius: "var(--radius-md)",
                      background: "var(--color-surface-raised)",
                      border: "1px solid var(--color-border)",
                    }}
                  >
                    <div className="row between">
                      <strong>{sess.name}</strong>
                      <span className="muted num" style={{ fontSize: "0.85rem" }}>{sess.est_minutes} min</span>
                    </div>
                    <ol style={{ margin: "6px 0 0 0", paddingLeft: "1.1rem", fontSize: "0.85rem" }}>
                      {sess.exercises.map((ex, eIdx) => (
                        <li key={eIdx}>
                          <span>{ex.exercise_id || "Ejercicio"}</span> · <span className="num">{ex.sets} series</span> × {ex.reps_min}-{ex.reps_max} reps · RIR {ex.rir}
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <div className="row" style={{ justifyContent: "flex-end" }}>
            <Button variant="secondary" onClick={onClose}>Cerrar</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function AutoregulationCard() {
  const auto = useApi<AutoregulatedSession | null>("/me/autoregulation");
  if (!auto.data || !auto.data.session || !auto.data.readiness_band) return null;

  const bandTone = {
    optimal: "success",
    moderate: "info",
    low: "warning",
    critical: "danger",
  } as const;

  return (
    <Card>
      <div className="row between" style={{ alignItems: "center", marginBottom: "var(--space-2)" }}>
        <div className="row" style={{ gap: "var(--space-2)", alignItems: "center" }}>
          <Badge tone={bandTone[auto.data.readiness_band] ?? "neutral"}>
            Autoregulación activa hoy
          </Badge>
          <strong style={{ fontSize: "0.95rem" }}>{auto.data.session.name}</strong>
        </div>
        <span className="muted" style={{ fontSize: "0.8rem" }}>TranIA Intelligence</span>
      </div>
      <p style={{ margin: "0 0 8px 0", fontSize: "0.9rem", lineHeight: 1.5 }}>
        {auto.data.coach_advice}
      </p>
      {auto.data.modifications && auto.data.modifications.length > 0 && (
        <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
          {auto.data.modifications.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function ExplainRoutineModal({ onClose }: { onClose: () => void }) {
  const [data, setData] = useState<RoutineExplanation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.explain.routine()
      .then(setData)
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <Modal title="Por qué esta rutina (explicabilidad algorítmica)" onClose={onClose}>
      {loading ? (
        <p className="muted">Recuperando las decisiones del motor de rutinas…</p>
      ) : error ? (
        <Alert tone="danger">{error}</Alert>
      ) : data ? (
        <div className="stack" style={{ gap: "var(--space-3)" }}>
          <div className="row between" style={{ alignItems: "center" }}>
            <Badge tone="success">Motor {data.engine_version}</Badge>
            <span className="muted" style={{ fontSize: "0.85rem" }}>Objetivo: {GOALS[data.goal] ?? data.goal}</span>
          </div>
          {data.key_points.length > 0 && (
            <ul style={{ margin: 0, paddingLeft: "1.2rem" }}>
              {data.key_points.map((kp, idx) => <li key={idx} style={{ marginBottom: 4 }}>{kp}</li>)}
            </ul>
          )}
          <div>
            <strong>Decisiones razonadas del motor:</strong>
            <ol style={{ margin: "var(--space-2) 0 0", paddingLeft: "1.2rem", fontSize: "0.9rem" }}>
              {data.decisions.map((d, i) => <li key={i} style={{ marginBottom: 4 }}>{d.message}</li>)}
            </ol>
          </div>
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <Button variant="secondary" onClick={onClose}>Cerrar</Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

/** Genera la rutina; si ya hay una activa, pide confirmación antes de reemplazarla. */
export function RegenerateButton({ active, busy, label, onConfirm }: { active: boolean; busy: boolean; label: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button variant={active ? "secondary" : "primary"} icon="activity" disabled={busy} onClick={() => (active ? setAsking(true) : onConfirm())}>{label}</Button>
      {asking && (
        <Modal title="¿Seguro que quieres regenerar tu rutina?" onClose={() => setAsking(false)}>
          <p style={{ margin: 0 }}>Se reemplazará tu rutina actual por una nueva y la actual quedará archivada. <strong>Tus registros de entrenamiento no se borran</strong>: el historial, las marcas y tus medidas se conservan.</p>
          <div className="row" style={{ justifyContent: "flex-end", marginTop: "var(--space-4)" }}>
            <Button variant="ghost" onClick={() => setAsking(false)}>Cancelar</Button>
            <Button onClick={() => { setAsking(false); onConfirm(); }}>Sí, regenerar</Button>
          </div>
        </Modal>
      )}
    </>
  );
}

/** Tira de la semana: un botón por día (L–D) con la sesión que toca, la de hoy resaltada y las ya hechas marcadas. */
export function WeekStrip({ sessions, done, openId, onPick, now = new Date() }: { sessions: PlanSession[]; done: Set<string>; openId: string | null; onPick: (s: PlanSession) => void; now?: Date }) {
  if (!sessions.some((s) => s.weekday != null)) return null;
  const today = weekdayIndex(now);
  return (
    <nav className="weekstrip" aria-label="Tu semana de entrenamiento">
      {WEEKDAYS.map((name, d) => {
        const s = sessions.find((x) => x.weekday === d);
        const isDone = Boolean(s && (done.has(s.id) || done.has(s.name)));
        const cls = ["weekstrip-day", d === today && "today", s && "has", isDone && "done", s && openId === s.id && "open"].filter(Boolean).join(" ");
        const text = `${name}${d === today ? " (hoy)" : ""}`;
        return s ? (
          <button key={d} type="button" className={cls} aria-label={`${text}: ${s.name}${isDone ? ", hecha" : ""}`} aria-pressed={openId === s.id} onClick={() => onPick(s)}>
            <span className="weekstrip-name">{name.slice(0, 3)}</span>
            <span className="weekstrip-dot"><Icon name={isDone ? "check" : "dumbbell"} size={14} /></span>
          </button>
        ) : (
          <div key={d} className={cls} role="img" aria-label={`${text}: descanso`}>
            <span className="weekstrip-name">{name.slice(0, 3)}</span>
            <span className="weekstrip-dot rest" />
          </div>
        );
      })}
    </nav>
  );
}

/** Músculos principales de una sesión, de más a menos ejercicios («Pecho, Tríceps»). */
function sessionMuscles(s: PlanSession): string {
  const count: Record<string, number> = {};
  s.exercises.forEach((e) => { count[e.primary_muscle] = (count[e.primary_muscle] ?? 0) + 1; });
  return Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([m]) => label(MUSCLE_LABEL, m)).join(", ");
}

/** Rutina completa con las sesiones, series y justificación de las decisiones. */
export function PlanView({ plan, onStart, onChanged, highlight, own, done }: { plan: WorkoutPlan; onStart?: (s: PlanSession) => void; onChanged?: () => void; highlight?: { id: string; label: string }; own?: boolean; done?: Set<string> }) {
  const [showMesocycle, setShowMesocycle] = useState(false);
  const moving = useAction();
  const canMove = Boolean(onChanged) && plan.status === "active" && plan.sessions.length > 1;
  /** Reordena los días: intercambia la sesión con su vecina y guarda el nuevo orden completo. */
  const move = async (i: number, dir: -1 | 1) => {
    const ids = plan.sessions.map((x) => x.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    if (await moving.run(() => http.put(`/workout-plans/${plan.id}/sessions/order`, { session_ids: ids }))) onChanged?.();
  };
  const [showExplain, setShowExplain] = useState(false);
  // El lápiz de cada sesión abre el editor: día de la semana, ejercicios, series y repeticiones.
  const [editing, setEditing] = useState<PlanSession | null>(null);
  const canEdit = Boolean(onChanged) && plan.status === "active";
  // Solo una sesión abierta a la vez (la de hoy, o la primera): el resto queda plegado con su resumen
  const [openId, setOpenId] = useState<string | null>(highlight?.id ?? plan.sessions[0]?.id ?? null);
  const listRef = useRef<HTMLDivElement>(null);
  const pickDay = (s: PlanSession) => {
    setOpenId(s.id);
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-session="${s.id}"]`)?.scrollIntoView?.({ behavior: "smooth", block: "start" }));
  };
  return (
    <div className="stack">
      <div className="row between" style={{ flexWrap: "wrap", gap: "var(--space-2)" }}>
        <div>
          <h2>{plan.name}</h2>
          <p className="muted">Generada el {dateFmt(plan.created_at)} · motor {plan.generator_version}</p>
        </div>
        <div className="row" style={{ gap: "var(--space-2)", alignItems: "center" }}>
          <Button variant="secondary" icon="calendar" onClick={() => setShowMesocycle(true)}>
            Ver mesociclo (5 semanas)
          </Button>
          <Button variant="secondary" icon="sparkles" onClick={() => setShowExplain(true)}>
            Por qué esta rutina
          </Button>
          <Badge tone={plan.status === "active" ? "success" : "neutral"}>{plan.status === "active" ? "Activa" : "Archivada"}</Badge>
        </div>
      </div>
      {moving.error && <Alert tone="danger">{moving.error}</Alert>}
      <WeekStrip sessions={plan.sessions} done={done ?? new Set()} openId={openId} onPick={pickDay} />
      <div className="grid two session-list" ref={listRef}>
        {plan.sessions.map((s, i) => {
          const open = openId === s.id;
          const isDone = Boolean(done && (done.has(s.id) || done.has(s.name)));
          return (
          <div key={s.id} data-session={s.id} className={`session-item${open ? " open" : ""}`}>
          <section className={`card session-card${open ? " open" : ""}`}>
            <header className="session-head">
              <div className="session-main" onClick={() => setOpenId(open ? null : s.id)}>
                <span className="session-num" aria-hidden="true">{s.day_index}</span>
                <span className="session-id">
                  <span className="session-name">
                    {s.name}
                    {highlight?.id === s.id && <Badge tone="primary">{highlight.label}</Badge>}
                    {isDone && <Badge tone="success">Hecha</Badge>}
                  </span>
                  <span className="session-sub"><span className="sr-only">Día {s.day_index}. </span>{s.weekday != null && <><span>{WEEKDAYS[s.weekday]}</span>{" · "}</>}{s.est_minutes} min{s.cardio ? ` + ${s.cardio.minutes} cardio` : ""}</span>
                </span>
              </div>
              <div className="session-tools">
                {canMove && <>
                  <Button variant="ghost" size="sm" icon="arrow-up" disabled={moving.busy || i === 0} aria-label={`Subir ${s.name} un día`} onClick={() => move(i, -1)} />
                  <Button variant="ghost" size="sm" icon="arrow-down" disabled={moving.busy || i === plan.sessions.length - 1} aria-label={`Bajar ${s.name} un día`} onClick={() => move(i, 1)} />
                </>}
                {canEdit && <Button variant="ghost" size="sm" icon="edit" aria-label={`Editar ${s.name} (día ${s.day_index})`} title="Editar ejercicios, series y día" onClick={() => setEditing(s)} />}
                <button type="button" className="session-toggle" aria-expanded={open} aria-label={`${open ? "Ocultar" : "Mostrar"} los ejercicios de ${s.name}`} onClick={() => setOpenId(open ? null : s.id)}><Icon name="chevron-down" size={18} /></button>
              </div>
            </header>
            {!open && (
              <button type="button" className="session-summary" onClick={() => setOpenId(s.id)} aria-label={`Ver los ${s.exercises.length} ejercicios de ${s.name}`}>
                <span><b className="num">{s.exercises.length}</b> ejercicios{sessionMuscles(s) ? ` · ${sessionMuscles(s)}` : ""}</span>
                <span className="muted">Ver</span>
              </button>
            )}
            {onStart && plan.status === "active" && <Button style={{ marginBottom: open ? "var(--space-3)" : 0 }} variant={open ? "primary" : "secondary"} onClick={() => onStart(s)}>Empezar sesión</Button>}
            {open && <>
            <WarmupSection items={s.warmup} />
            <ol className="exercise-list">
              {s.exercises.map((e) => (
                <li key={e.id} className="plan-ex">
                  <ExerciseThumb id={e.exercise_id} muscle={e.primary_muscle} size="sm" />
                  <div className="plan-ex-body">
                  <div className="exercise-line"><strong>{e.exercise_name}</strong><span className="exercise-tag"><Badge tone={e.role === "main" ? "primary" : e.role === "secondary" ? "info" : "neutral"}>{ROLE[e.role]}</Badge></span></div>
                  <div className="muted" style={{ fontSize: ".85rem" }}><span className="num" style={{ color: "var(--color-text-primary)" }}>{e.sets} × {e.reps_min === e.reps_max ? e.reps_min : `${e.reps_min}–${e.reps_max}`}</span> · descanso {e.rest_seconds}s · RIR {e.rir_target}</div>
                  <ExerciseHelp collapsible name={e.exercise_name} topics={["why", "reps", "rir", "rest"]}
                    ctx={{ role: e.role, sets: e.sets, reps_min: e.reps_min, reps_max: e.reps_max, rest_seconds: e.rest_seconds, rir_target: e.rir_target, justification: e.justification, goal: plan.goal }} />
                  </div>
                </li>))}
            </ol>
            <CardioSection cardio={s.cardio} />
            </>}
          </section>
          </div>);
        })}
      </div>
      <Card title="Series semanales por músculo">
        <div className="stack" style={{ gap: "var(--space-3)" }}>{Object.entries(plan.weekly_sets).map(([m, v]) => (
          <div key={m}><div className="row between"><span>{label(MUSCLE_LABEL, m)}</span><span className="num">{v}</span></div><ProgressBar tone="info" label={`Series de ${label(MUSCLE_LABEL, m)}`} value={v} max={20} /></div>))}</div>
      </Card>
      <Card title="¿Por qué esta rutina?">
        <ul style={{ margin: 0, paddingLeft: "1.1rem", display: "grid", gap: "var(--space-2)" }}>{plan.rationale.map((d, i) => <li key={i}>{d.message}</li>)}</ul>
      </Card>
      {plan.warnings.length > 0 && <div className="stack" style={{ gap: "var(--space-2)" }}>{plan.warnings.map((w, i) => <Alert key={i} tone={i === plan.warnings.length - 1 ? "info" : "warning"}>{w}</Alert>)}</div>}
      {showMesocycle && <MesocycleModal planId={plan.id} onClose={() => setShowMesocycle(false)} />}
      {showExplain && <ExplainRoutineModal onClose={() => setShowExplain(false)} />}
      {editing && <EditSessionModal canCreate={own} plan={plan} session={editing} onClose={() => setEditing(null)} onSaved={() => onChanged?.()} />}
    </div>
  );
}

function usePlanBlock(base: string) {
  const profile = useApi<SportProfile>(`${base}/sport-profile`);
  const plans = useApi<PlanSummary[]>(`${base === "/me" ? "/me" : base}/workout-plans`);
  const active = plans.data?.find((p) => p.status === "active");
  const full = useApi<WorkoutPlan>(active ? `/workout-plans/${active.id}` : null);
  const act = useAction();
  const generate = async () => { if (await act.run(() => http.post(`${base}/workout-plans/generate`))) { plans.reload(); full.reload(); } };
  const noProfile = profile.error !== null && /perfil/i.test(profile.error);
  return { profile, plans, active, full, act, generate, noProfile };
}

/** Pantalla del personal: perfil deportivo + rutina de un socio. */
export function MemberTraining() {
  const { id } = useParams();
  const member = useApi<Member>(`/members/${id}`);
  const t = usePlanBlock(`/members/${id}`);
  const [editing, setEditing] = useState(false);
  return (
    <>
      <PageHead title={member.data ? `${member.data.first_name} ${member.data.last_name}` : "Socio"} subtitle="Perfil deportivo y rutina" action={<Link className="btn secondary" to="/members">Volver a socios</Link>} />
      <Loading error={member.error} loading={member.loading} />
      <Card title="Perfil deportivo" action={t.profile.data && !editing && <Button size="sm" variant="secondary" icon="edit" onClick={() => setEditing(true)}>Editar</Button>}>
        {t.profile.loading ? <p className="muted">Cargando…</p> : (editing || t.noProfile) ? (
          <ProfileForm base={`/members/${id}`} profile={t.profile.data} onSaved={() => { setEditing(false); t.profile.reload(); }} />
        ) : t.profile.data ? (
          <div className="grid kpis">
            <StatCard label="Objetivo" value={GOALS[t.profile.data.goal]} tone="accent" />
            <StatCard label="Experiencia" value={LEVELS[t.profile.data.experience_level]} />
            <StatCard label="Disponibilidad" value={`${t.profile.data.days_per_week} d`} hint={`${t.profile.data.session_minutes} min por sesión`} tone="info" />
            <StatCard label="Limitaciones" value={t.profile.data.limitations.length || "—"} hint={t.profile.data.limitations.map((l) => label(JOINTS, l)).join(", ")} />
          </div>
        ) : <Alert tone="danger">{t.profile.error}</Alert>}
      </Card>
      {t.profile.data && !editing && (
        <>
          <div className="row"><RegenerateButton active={Boolean(t.active)} busy={t.act.busy} onConfirm={t.generate} label={t.active ? "Generar nueva rutina" : "Generar rutina"} />
            {t.active && <span className="muted">La rutina activa actual se archivará.</span>}</div>
          {t.act.error && <Alert tone="danger">{t.act.error}</Alert>}
          {t.full.data && <PlanView plan={t.full.data} onChanged={t.full.reload} />}
          <ProgressPanel base={`/members/${id}`} canResolve />
        </>
      )}
    </>
  );
}

type TrainingSubTab = "routine" | "classes" | "catalog";

const TRAINING_TABS: SegmentItem<TrainingSubTab>[] = [
  { key: "routine", label: "Mi rutina", icon: "dumbbell" },
  { key: "classes", label: "Clases y actividades", icon: "calendar" },
  { key: "catalog", label: "Catálogo de ejercicios", icon: "activity" },
];

/** Pestaña «Entrenar» del socio con sub-apartados organizados. */
export function MyTraining() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab");
  const subTab: TrainingSubTab = rawTab === "classes" || rawTab === "catalog" ? rawTab : "routine";
  const handleTabChange = (t: TrainingSubTab) => {
    setSearchParams(t === "routine" ? {} : { tab: t }, { replace: true });
  };

  const t = usePlanBlock("/me");
  const [editing, setEditing] = useState(false);
  const nav = useNavigate();
  const current = useApi<WorkoutLogData | null>("/me/workouts/current");
  const plan = t.full.data;
  // Igual que en Inicio: la sesión que toca HOY según los días enlazados (o la siguiente si ya has entrenado), no la primera
  const history = useApi<WorkoutSummary[]>(plan ? "/me/workouts" : null);
  const pick = plan ? pickHomeSession(plan.sessions, history.data ?? []) : null;
  // Pendiente hasta que llegue el historial (o falle): con `loading` habría un parpadeo tarjeta → esqueleto → tarjeta
  const pickPending = Boolean(plan) && !history.data && !history.error;
  const startAct = useAction();
  const start = async (s: PlanSession) => {
    let id: string | null = null;
    if (await startAct.run(async () => { id = (await http.post<WorkoutLogData>("/me/workouts/start", { session_id: s.id })).id; }) && id) nav(`/training/session/${id}`);
  };
  return (
    <div className="train-page">
      <PageHead
        title="Entrenar"
        subtitle={
          subTab === "routine"
            ? "Tu plan personalizado, sesión de hoy y runner"
            : subTab === "classes"
            ? "Horario semanal, reserva de plazas y actividades dirigidas"
            : "Buscador de ejercicios, músculos, técnica y alternativas"
        }
      />

      <SegmentedNav
        items={TRAINING_TABS}
        activeKey={subTab}
        onChange={handleTabChange}
        ariaLabel="Subsecciones de entrenamiento"
      />

      {subTab === "routine" && (
        <>
          {t.profile.loading && !t.profile.data ? (
            <div className="stack" style={{ gap: "var(--space-4)" }}>
              <Card className="workout">
                <div className="row between" style={{ alignItems: "center", gap: "var(--space-3)" }}>
                  <div className="stack" style={{ flex: 1, gap: "var(--space-2)" }}>
                    <Skeleton width={200} height={22} />
                    <Skeleton width={150} height={14} />
                  </div>
                  <Skeleton width={156} height={48} style={{ borderRadius: "var(--radius-lg)" }} />
                </div>
              </Card>
              <div className="row">
                <Skeleton width={185} height={40} style={{ borderRadius: "var(--radius-md)" }} />
                <Skeleton width={195} height={40} style={{ borderRadius: "var(--radius-md)" }} />
              </div>
              <div className="grid two">
                {[0, 1].map((i) => (
                  <Card key={i} title={<Skeleton width={150} height={20} />}>
                    <SkeletonLines lines={4} />
                  </Card>
                ))}
              </div>
            </div>
          ) : (editing || t.noProfile) ? (
            <Card title={t.noProfile ? "Cuéntanos sobre ti" : "Editar perfil"}><ProfileForm base="/me" profile={t.profile.data} onSaved={() => { setEditing(false); t.profile.reload(); }} /></Card>
          ) : t.profile.error ? <Alert tone="danger">{t.profile.error}</Alert> : (
            <>
              {current.data && <Alert tone="info">Tienes una sesión en curso: <strong>{current.data.session_name}</strong>. <Button size="sm" onClick={() => nav(`/training/session/${current.data!.id}`)}>Continuar</Button></Alert>}
              {startAct.error && <Alert tone="danger">{startAct.error}</Alert>}
              <AutoregulationCard />
              {pickPending && <Card className="workout"><Skeleton width="55%" height={22} /><Skeleton width="35%" height={14} style={{ marginTop: 8 }} /></Card>}
              {!pickPending && pick && (
                <WorkoutCard
                  title={pick.session.name}
                  badge={pickBadge(pick) || (pick.mode === "today" ? "Hoy" : "Siguiente")}
                  badgeTone={pick.mode === "today" ? "primary" : "neutral"}
                  exercises={pick.session.exercises.length}
                  minutes={pick.session.est_minutes}
                  preview={pick.session.exercises.map((e) => e.exercise_name)}
                  note={pick.mode === "next" ? (pick.restDay ? "Hoy no tienes sesión programada." : "Hoy ya has entrenado. ¡Buen trabajo!") : undefined}
                  action={<Button size="lg" icon="play" variant="primary" onClick={() => start(pick.session)}>Empezar sesión</Button>}
                />
              )}
              {t.profile.data && (
                <div className="train-profile" aria-label="Tu perfil deportivo">
                  <Badge tone="primary">{GOALS[t.profile.data.goal] ?? t.profile.data.goal}</Badge>
                  <Badge tone="info">{LEVELS[t.profile.data.experience_level] ?? t.profile.data.experience_level}</Badge>
                  <Badge tone="neutral">{`${t.profile.data.days_per_week} d/sem · ${t.profile.data.session_minutes} min`}</Badge>
                  {t.profile.data.limitations.length > 0 && <Badge tone="warning">{`${t.profile.data.limitations.length} limitación${t.profile.data.limitations.length > 1 ? "es" : ""}`}</Badge>}
                </div>
              )}
              <div className="row">
                <RegenerateButton active={Boolean(t.active)} busy={t.act.busy} onConfirm={t.generate} label={t.active ? "Regenerar mi rutina" : "Generar mi rutina"} />
                <Button variant="secondary" icon="edit" onClick={() => setEditing(true)}>Editar perfil deportivo</Button>
              </div>
              {t.act.error && <Alert tone="danger">{t.act.error}</Alert>}
              {!plan && (t.plans.loading || t.full.loading) ? (
                <div className="grid two">
                  {[0, 1].map((i) => (
                    <Card key={i} title={<Skeleton width={150} height={20} />}>
                      <SkeletonLines lines={4} />
                    </Card>
                  ))}
                </div>
              ) : plan ? (
                <PlanView own plan={plan} onStart={start} onChanged={t.full.reload} done={doneThisWeek(history.data ?? [])} highlight={pick ? { id: pick.session.id, label: pick.mode === "today" ? "Hoy toca" : "Siguiente" } : undefined} />
              ) : (
                <Alert tone="info">Aún no tienes rutina. Genera la primera con el botón de arriba.</Alert>
              )}
            </>
          )}
        </>
      )}

      {subTab === "classes" && <MemberClasses embedded />}

      {subTab === "catalog" && <ExerciseCatalogView />}
    </div>
  );
}

