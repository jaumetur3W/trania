import { useState } from "react";
import { http, type ExerciseProposal } from "../api";
import { useApi } from "../hooks";
import { Alert, Button, Card, Field, Input, Modal, Select, Textarea } from "../ui";
import { useAction } from "./common";
import { DIFFICULTY, EQUIPMENT, JOINTS, MUSCLE, MUSCLE_LABEL, PATTERN, label } from "./labels";

function Chips({ title, options, value, onChange }: { title: string; options: Record<string, string>; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div role="group" aria-label={title}>
      <p className="muted" style={{ margin: "0 0 var(--space-1)" }}>{title}</p>
      <div className="row" style={{ flexWrap: "wrap", gap: "var(--space-1)" }}>
        {Object.entries(options).map(([k, v]) => {
          const on = value.includes(k);
          return <button type="button" key={k} className={`chip${on ? " on" : ""}`} aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== k) : [...value, k])}>{v}</button>;
        })}
      </div>
    </div>
  );
}

/** Completar la ficha antes de publicar: el generador de rutinas usará estos datos con cualquier persona. */
function ReviewModal({ p, onClose, onDone }: { p: ExerciseProposal; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(p.name);
  const [description, setDescription] = useState(p.description ?? "");
  const [muscle, setMuscle] = useState(p.primary_muscle);
  const [secondary, setSecondary] = useState<string[]>([]);
  const [type, setType] = useState(p.exercise_type);
  const [equipment, setEquipment] = useState(p.equipment);
  const [pattern, setPattern] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [joints, setJoints] = useState<string[]>([]);
  const [jointsChecked, setJointsChecked] = useState(false);
  const act = useAction();
  const complete = name.trim().length >= 2 && pattern !== "" && difficulty !== "" && equipment.length > 0 && jointsChecked;
  const { custom: _custom, ...patterns } = PATTERN;

  const send = async (path: string, body?: object) => {
    if (await act.run(() => http.post(`/platform/exercise-proposals/${p.id}/${path}`, body))) { onDone(); onClose(); }
  };

  return (
    <Modal title={`Revisar ${p.name}`} onClose={onClose}>
      <div className="stack" style={{ gap: "var(--space-3)" }}>
        <Field label="Nombre"><Input value={name} maxLength={150} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Descripción"><Textarea value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} /></Field>
        <Field label="Músculo principal"><Select value={muscle} onChange={(e) => setMuscle(e.target.value)}>{Object.entries(MUSCLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Chips title="Músculos secundarios" options={MUSCLE_LABEL} value={secondary} onChange={setSecondary} />
        <Field label="Tipo"><Select value={type} onChange={(e) => setType(e.target.value as ExerciseProposal["exercise_type"])}><option value="compound">Compuesto</option><option value="isolation">Aislamiento</option></Select></Field>
        <Chips title="Material" options={EQUIPMENT} value={equipment} onChange={setEquipment} />
        <Field label="Patrón de movimiento"><Select value={pattern} onChange={(e) => setPattern(e.target.value)}><option value="">Elige…</option>{Object.entries(patterns).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Dificultad"><Select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}><option value="">Elige…</option>{Object.entries(DIFFICULTY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Chips title="Articulaciones que carga" options={JOINTS} value={joints} onChange={setJoints} />
        <label className="row" style={{ gap: "var(--space-2)" }}>
          <input type="checkbox" checked={jointsChecked} onChange={(e) => setJointsChecked(e.target.checked)} />
          <span>He revisado las articulaciones (se usan para proteger a quien tiene limitaciones)</span>
        </label>
        {act.error && <Alert tone="danger">{act.error}</Alert>}
        <div className="row" style={{ justifyContent: "space-between", gap: "var(--space-2)" }}>
          <Button variant="danger" disabled={act.busy} onClick={() => void send("reject")}>Rechazar</Button>
          <Button busy={act.busy} disabled={!complete} onClick={() => void send("approve", {
            name: name.trim(), description: description.trim() || null, primary_muscle: muscle,
            secondary_muscles: secondary.filter((m) => m !== muscle), exercise_type: type, equipment,
            movement_pattern: pattern, difficulty: Number(difficulty), joint_stress: joints,
            rest_seconds: type === "compound" ? 120 : 90,
          })}>Publicar en el catálogo</Button>
        </div>
      </div>
    </Modal>
  );
}

/** Ejercicios que han creado las personas usuarias, pendientes de pasar (o no) al catálogo general. */
export function ExerciseProposals() {
  const { data, error, reload } = useApi<ExerciseProposal[]>("/platform/exercise-proposals");
  const [open, setOpen] = useState<ExerciseProposal | null>(null);
  const rows = Array.isArray(data) ? data : [];
  return (
    <Card title={`Ejercicios propuestos${rows.length ? ` · ${rows.length}` : ""}`}>
      {error && <Alert tone="danger">{error}</Alert>}
      {!error && data && rows.length === 0 && <p className="muted" style={{ margin: 0 }}>No hay ejercicios pendientes de revisar.</p>}
      {rows.length > 0 && (
        <ul className="activity">
          {rows.map((p) => (
            <li key={p.id}>
              <span><strong>{p.name}</strong> <span className="muted">· {label(MUSCLE_LABEL, p.primary_muscle)}{p.same_name_count > 1 ? ` · propuesto ${p.same_name_count} veces` : ""}</span></span>
              <Button size="sm" variant="secondary" aria-label={`Revisar ${p.name}`} onClick={() => setOpen(p)}>Revisar</Button>
            </li>
          ))}
        </ul>
      )}
      {open && <ReviewModal p={open} onClose={() => setOpen(null)} onDone={reload} />}
    </Card>
  );
}
