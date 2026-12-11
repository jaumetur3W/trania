import { ExerciseIllustration, ExerciseTile } from "../exercises/ExerciseImage";
import { useState } from "react";
import { http, type Exercise } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Input, Modal, Select, Table } from "../ui";
import { FormBody, PageHead, useAction } from "./common";
import { DIFFICULTY, EQUIPMENT, JOINTS, MUSCLE, MUSCLE_LABEL, label } from "./labels";

function Detail({ ex, onClose }: { ex: Exercise; onClose: () => void }) {
  const alts = useApi<Exercise[]>(`/exercises/${ex.id}/alternatives`);
  return (
    <Modal title={ex.name} onClose={onClose}>
      <ExerciseIllustration ex={ex} name={ex.name} />
      <div className="row"><Badge tone="primary">{label(MUSCLE_LABEL, ex.primary_muscle)}</Badge><Badge tone="info">{ex.exercise_type === "compound" ? "Compuesto" : "Aislamiento"}</Badge><Badge>{DIFFICULTY[ex.difficulty]}</Badge></div>
      {ex.description && <p>{ex.description}</p>}
      <div className="grid two" style={{ gap: "var(--space-3)" }}>
        <div><span className="muted">Series</span><p className="num">{ex.sets_min}–{ex.sets_max}</p></div>
        <div><span className="muted">Repeticiones</span><p className="num">{ex.reps_min}–{ex.reps_max}</p></div>
        <div><span className="muted">Descanso</span><p className="num">{ex.rest_seconds}s</p></div>
        <div><span className="muted">RIR recomendado</span><p className="num">{ex.rir_recommended}</p></div>
      </div>
      <p className="muted">Material: {ex.equipment.map((e) => label(EQUIPMENT, e)).join(", ")}{ex.secondary_muscles.length > 0 && ` · Secundarios: ${ex.secondary_muscles.map((m) => label(MUSCLE_LABEL, m)).join(", ")}`}</p>
      {ex.instructions && ex.instructions.length > 0 && <div><h3>Cómo se hace</h3><ol>{ex.instructions.map((t, i) => <li key={i}>{t}</li>)}</ol></div>}
      {ex.tips && ex.tips.length > 0 && <div><h3>Consejos de ejecución</h3><ul>{ex.tips.map((t, i) => <li key={i}>{t}</li>)}</ul></div>}
      {ex.technique && !(ex.instructions && ex.instructions.length > 0) && <div><h3>Técnica</h3><p>{ex.technique}</p></div>}
      {ex.common_mistakes.length > 0 && <div><h3>Errores frecuentes</h3><ul>{ex.common_mistakes.map((m) => <li key={m}>{m}</li>)}</ul></div>}
      {ex.joint_stress.length > 0 && <Alert tone="warning">Carga especialmente: {ex.joint_stress.map((j) => label(JOINTS, j)).join(", ")}. Evítalo si tienes molestias en esa zona.</Alert>}
      {alts.data && alts.data.length > 0 && <div><h3>Alternativas compatibles</h3><div className="row">{alts.data.slice(0, 5).map((a) => <Badge key={a.id}>{a.name}</Badge>)}</div></div>}
    </Modal>
  );
}

function ExerciseForm({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const [f, setF] = useState({ name: "", primary_muscle: "chest", exercise_type: "compound", movement_pattern: "horizontal_push", equipment: ["dumbbell"] as string[], difficulty: "1", technique: "" });
  const { run, busy, error } = useAction();
  const toggle = (e: string) => setF({ ...f, equipment: f.equipment.includes(e) ? f.equipment.filter((x) => x !== e) : [...f.equipment, e] });
  return (
    <Modal title="Nuevo ejercicio propio" onClose={onClose}>
      <FormBody busy={busy} error={error} onSubmit={async () => { if (await run(() => http.post("/exercises", { ...f, difficulty: Number(f.difficulty), technique: f.technique || null }))) { onDone(); onClose(); } }}>
        <Field label="Nombre"><Input required minLength={2} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid two" style={{ gap: "var(--space-3)" }}>
          <Field label="Músculo principal"><Select value={f.primary_muscle} onChange={(e) => setF({ ...f, primary_muscle: e.target.value })}>{Object.entries(MUSCLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Tipo"><Select value={f.exercise_type} onChange={(e) => setF({ ...f, exercise_type: e.target.value })}><option value="compound">Compuesto</option><option value="isolation">Aislamiento</option></Select></Field>
          <Field label="Patrón de movimiento"><Input required pattern="[a-z_]{2,50}" title="minúsculas y guion bajo, p. ej. horizontal_push" value={f.movement_pattern} onChange={(e) => setF({ ...f, movement_pattern: e.target.value })} /></Field>
          <Field label="Dificultad"><Select value={f.difficulty} onChange={(e) => setF({ ...f, difficulty: e.target.value })}>{Object.entries(DIFFICULTY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        </div>
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}><legend className="muted" style={{ fontSize: ".85rem", marginBottom: 6 }}>Material necesario</legend>
          <div className="row">{Object.entries(EQUIPMENT).map(([k, v]) => <label key={k} className={`badge ${f.equipment.includes(k) ? "primary" : ""}`} style={{ cursor: "pointer" }}><input type="checkbox" className="sr-only" checked={f.equipment.includes(k)} onChange={() => toggle(k)} />{v}</label>)}</div></fieldset>
        <Field label="Técnica de ejecución"><Input value={f.technique} onChange={(e) => setF({ ...f, technique: e.target.value })} /></Field>
        <Alert tone="info">Tu ejercicio solo lo verá tu gimnasio y el generador de rutinas podrá usarlo sin cambios.</Alert>
      </FormBody>
    </Modal>
  );
}

export function ExerciseCatalogView({ showHeader = false }: { showHeader?: boolean }) {
  const [q, setQ] = useState(""); const [muscle, setMuscle] = useState(""); const [equipment, setEquipment] = useState(""); const [diff, setDiff] = useState("");
  const [open, setOpen] = useState<Exercise | null>(null);
  const qs = new URLSearchParams({ limit: "300" });
  if (q) qs.set("q", q); if (muscle) qs.set("muscle", muscle); if (equipment) qs.set("equipment", equipment); if (diff) qs.set("max_difficulty", diff);
  const { data, error, loading } = useApi<Exercise[]>(`/exercises?${qs}`);
  return (
    <>
      {showHeader && <PageHead title="Catálogo de ejercicios" subtitle="Buscador, músculos implicados, técnica y alternativas" />}
      <Card flush>
        <div className="toolbar" style={{ padding: "var(--space-4)" }}>
          <Field label="Buscar"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre del ejercicio" /></Field>
          <Field label="Músculo"><Select value={muscle} onChange={(e) => setMuscle(e.target.value)}><option value="">Todos los músculos</option>{Object.entries(MUSCLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Material"><Select value={equipment} onChange={(e) => setEquipment(e.target.value)}><option value="">Cualquier material</option>{Object.entries(EQUIPMENT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Dificultad"><Select value={diff} onChange={(e) => setDiff(e.target.value)}><option value="">Todas</option>{Object.entries(DIFFICULTY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        </div>
        {error && <div style={{ padding: "0 var(--space-4) var(--space-3)" }}><Alert tone="danger">{error}</Alert></div>}
        <Table loading={loading && !data} skeletonRows={6} rows={data ?? []} rowKey={(e) => e.id} empty="Sin ejercicios con esos filtros" columns={[
          { header: "", cell: (e) => <ExerciseTile ex={e} size="sm" /> },
          { header: "Ejercicio", cell: (e) => <button className="btn ghost sm" onClick={() => setOpen(e)}><strong>{e.name}</strong></button> },
          { header: "Músculo", cell: (e) => label(MUSCLE_LABEL, e.primary_muscle) },
          { header: "Material", cell: (e) => e.equipment.map((x) => label(EQUIPMENT, x)).join(" · ") },
          { header: "Nivel", cell: (e) => <Badge tone={e.difficulty === 1 ? "success" : e.difficulty === 2 ? "info" : "warning"}>{DIFFICULTY[e.difficulty]}</Badge> },
          { header: "Origen", cell: (e) => (e.gym_id ? <Badge tone="primary">Propio</Badge> : <span className="muted">TranIA</span>) },
        ]} />
      </Card>
      {open && <Detail ex={open} onClose={() => setOpen(null)} />}
    </>
  );
}

export default function Exercises() {
  const { can } = useAuth();
  const [q, setQ] = useState(""); const [muscle, setMuscle] = useState(""); const [equipment, setEquipment] = useState(""); const [diff, setDiff] = useState("");
  const [open, setOpen] = useState<Exercise | null>(null); const [adding, setAdding] = useState(false);
  const qs = new URLSearchParams({ limit: "300" });
  if (q) qs.set("q", q); if (muscle) qs.set("muscle", muscle); if (equipment) qs.set("equipment", equipment); if (diff) qs.set("max_difficulty", diff);
  const { data, error, loading, reload } = useApi<Exercise[]>(`/exercises?${qs}`);
  return (
    <>
      <PageHead title="Biblioteca de ejercicios" subtitle="Catálogo de TranIA y ejercicios propios del gimnasio" action={can("exercises:manage") && <Button icon="plus" onClick={() => setAdding(true)}>Ejercicio propio</Button>} />
      <Card flush>
        <div className="toolbar" style={{ padding: "var(--space-4)" }}>
          <Field label="Buscar"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre" /></Field>
          <Field label="Músculo"><Select value={muscle} onChange={(e) => setMuscle(e.target.value)}><option value="">Todos</option>{Object.entries(MUSCLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Material"><Select value={equipment} onChange={(e) => setEquipment(e.target.value)}><option value="">Cualquiera</option>{Object.entries(EQUIPMENT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Dificultad máx."><Select value={diff} onChange={(e) => setDiff(e.target.value)}><option value="">Cualquiera</option>{Object.entries(DIFFICULTY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        </div>
        {error && <div style={{ padding: "0 var(--space-4) var(--space-3)" }}><Alert tone="danger">{error}</Alert></div>}
        <Table loading={loading && !data} skeletonRows={6} rows={data ?? []} rowKey={(e) => e.id} empty="Sin ejercicios con esos filtros" columns={[
          { header: "", cell: (e) => <ExerciseTile ex={e} size="sm" /> },
          { header: "Ejercicio", cell: (e) => <button className="btn ghost sm" onClick={() => setOpen(e)}><strong>{e.name}</strong></button> },
          { header: "Músculo", cell: (e) => label(MUSCLE_LABEL, e.primary_muscle) },
          { header: "Material", cell: (e) => e.equipment.map((x) => label(EQUIPMENT, x)).join(" · ") },
          { header: "Nivel", cell: (e) => <Badge tone={e.difficulty === 1 ? "success" : e.difficulty === 2 ? "info" : "warning"}>{DIFFICULTY[e.difficulty]}</Badge> },
          { header: "Origen", cell: (e) => (e.gym_id ? <Badge tone="primary">Propio</Badge> : <span className="muted">TranIA</span>) },
        ]} />
      </Card>
      {open && <Detail ex={open} onClose={() => setOpen(null)} />}
      {adding && <ExerciseForm onDone={reload} onClose={() => setAdding(false)} />}
    </>
  );
}
