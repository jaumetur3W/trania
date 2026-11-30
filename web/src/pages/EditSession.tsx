import { useMemo, useState } from "react";
import { http, type Exercise, type PlanSession, type WorkoutPlan } from "../api";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Field, Input, Modal, Select } from "../ui";
import { useAction } from "./common";
import { CustomExerciseForm } from "./CustomExercise";
import { MUSCLE_LABEL, ROLE, label } from "./labels";
import { WEEKDAYS } from "../schedule";
import { MAX_EXERCISES, addLine, buildEditBody, linesFrom, moveLine, removeLine, validateLines, type EditLine } from "../planEdit";

/** Editar una sesión de la rutina (botón del lápiz): día de la semana, ejercicios (añadir, quitar, reordenar), series y repeticiones. */
export function EditSessionModal({ plan, session, onClose, onSaved, canCreate = false }: {
  plan: WorkoutPlan; session: PlanSession; onClose: () => void; onSaved: () => void;
  /** Solo en la rutina propia: crear ejercicios que no están en la biblioteca. */
  canCreate?: boolean;
}) {
  const [lines, setLines] = useState<EditLine[]>(() => linesFrom(session));
  const [weekday, setWeekday] = useState(session.weekday == null ? "" : String(session.weekday));
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const catalog = useApi<Exercise[]>(adding ? "/exercises?limit=300" : null);
  const act = useAction();
  const problem = validateLines(lines);

  const matches = useMemo(() => {
    const n = q.trim().toLowerCase();
    const have = new Set(lines.map((l) => l.exercise_id));
    return (catalog.data ?? [])
      .filter((e) => !have.has(e.id) && (!n || e.name.toLowerCase().includes(n) || label(MUSCLE_LABEL, e.primary_muscle).toLowerCase().includes(n)))
      .slice(0, 8);
  }, [catalog.data, lines, q]);

  const patch = (key: string, p: Partial<EditLine>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));

  const save = async () => {
    if (problem) return;
    const day = weekday === "" ? null : Number(weekday);
    const changedDay = day !== (session.weekday ?? null);
    const ok = await act.run(() => http.put(`/workout-plans/${plan.id}/sessions/${session.id}`, buildEditBody(lines, changedDay ? day : undefined)));
    if (ok) { onSaved(); onClose(); }
  };

  return (
    <Modal title={`Editar ${session.name}`} onClose={onClose}>
      <div className="stack" style={{ gap: "var(--space-3)" }}>
        <Field label="Día de la semana">
          <Select aria-label="Día de la semana" value={weekday} onChange={(e) => setWeekday(e.target.value)}>
            <option value="">Sin día fijo</option>
            {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </Select>
        </Field>
        <p className="muted" style={{ margin: 0, fontSize: ".8rem" }}>Si ese día ya lo tiene otra sesión, las dos se intercambian.</p>

        <ol className="sessionedit" aria-label="Ejercicios de la sesión">
          {lines.map((l, i) => (
            <li key={l.key} className="sessionedit-row">
              <div className="exercise-line">
                <strong>{l.name}</strong>
                <span className="exercise-tag"><Badge tone={l.role === "main" ? "primary" : l.role === "secondary" ? "info" : "neutral"}>{l.role ? ROLE[l.role] : "Nuevo"}</Badge></span>
              </div>
              <div className="sessionedit-fields">
                <label><span>Series</span><Input inputMode="numeric" aria-label={`Series de ${l.name}`} value={l.sets} onChange={(e) => patch(l.key, { sets: e.target.value })} /></label>
                <label><span>Reps mín.</span><Input inputMode="numeric" aria-label={`Repeticiones mínimas de ${l.name}`} value={l.reps_min} onChange={(e) => patch(l.key, { reps_min: e.target.value })} /></label>
                <label><span>Reps máx.</span><Input inputMode="numeric" aria-label={`Repeticiones máximas de ${l.name}`} value={l.reps_max} onChange={(e) => patch(l.key, { reps_max: e.target.value })} /></label>
                <div className="sessionedit-actions">
                  <Button variant="ghost" size="sm" aria-label={`Subir ${l.name}`} disabled={i === 0} onClick={() => setLines((ls) => moveLine(ls, l.key, -1))}>↑</Button>
                  <Button variant="ghost" size="sm" aria-label={`Bajar ${l.name}`} disabled={i === lines.length - 1} onClick={() => setLines((ls) => moveLine(ls, l.key, 1))}>↓</Button>
                  <Button variant="ghost" size="sm" icon="trash" aria-label={`Quitar ${l.name}`} onClick={() => setLines((ls) => removeLine(ls, l.key))} />
                </div>
              </div>
            </li>
          ))}
        </ol>

        {creating ? (
          <CustomExerciseForm initialName={q.trim()} onCancel={() => setCreating(false)}
            onCreated={(e) => { setLines((ls) => addLine(ls, e)); setQ(""); setCreating(false); setAdding(false); }} />
        ) : adding ? (
          <div className="stack" style={{ gap: "var(--space-2)" }}>
            <Input aria-label="Buscar ejercicio" placeholder="Nombre o músculo" value={q} onChange={(e) => setQ(e.target.value)} />
            {catalog.error && <Alert tone="danger">{catalog.error}</Alert>}
            {matches.length === 0 && !catalog.loading && <p className="muted" style={{ margin: 0 }}>Ningún ejercicio coincide.</p>}
            <div className="stack" style={{ gap: "var(--space-1)" }}>
              {matches.map((e) => (
                <Button key={e.id} variant="secondary" size="sm" style={{ justifyContent: "flex-start" }} onClick={() => { setLines((ls) => addLine(ls, e)); setQ(""); setAdding(false); }}>
                  {e.name} · {label(MUSCLE_LABEL, e.primary_muscle)}{e.is_custom ? " · tuyo" : ""}
                </Button>
              ))}
            </div>
            {canCreate && <div><Button variant="ghost" size="sm" icon="plus" disabled={lines.length >= MAX_EXERCISES} onClick={() => setCreating(true)}>¿No está? Crear ejercicio propio</Button></div>}
          </div>
        ) : (
          <div><Button variant="secondary" size="sm" icon="plus" onClick={() => setAdding(true)}>Añadir ejercicio</Button></div>
        )}

        {problem && <Alert tone="warning">{problem}</Alert>}
        {act.error && <Alert tone="danger">{act.error}</Alert>}
        <div className="row" style={{ justifyContent: "flex-end", gap: "var(--space-2)" }}>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button busy={act.busy} disabled={Boolean(problem)} onClick={() => void save()}>Guardar cambios</Button>
        </div>
      </div>
    </Modal>
  );
}
