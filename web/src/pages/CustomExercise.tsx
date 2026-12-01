import { useState } from "react";
import { http, type Exercise } from "../api";
import { Alert, Button, Field, Input, Select, Textarea } from "../ui";
import { useAction } from "./common";
import { EQUIPMENT, MUSCLE, label } from "./labels";

/** Crear un ejercicio que no está en la biblioteca. Es privado; TranIA lo revisa para ampliar el catálogo general. */
export function CustomExerciseForm({ initialName, onCreated, onCancel }: { initialName: string; onCreated: (e: Exercise) => void; onCancel: () => void }) {
  const [name, setName] = useState(initialName);
  const [muscle, setMuscle] = useState("");
  const [type, setType] = useState("");
  const [equipment, setEquipment] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const act = useAction();
  const complete = name.trim().length >= 2 && muscle !== "" && type !== "" && equipment.length > 0;

  const create = async () => {
    let created: Exercise | null = null;
    const ok = await act.run(async () => {
      created = await http.post<Exercise>("/me/exercises", { name, primary_muscle: muscle, exercise_type: type, equipment, description: description.trim() || null });
    });
    if (ok && created) onCreated(created);
  };

  return (
    <div className="stack" role="group" aria-label="Nuevo ejercicio propio" style={{ gap: "var(--space-2)" }}>
      <Field label="Nombre del ejercicio"><Input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Músculo principal">
        <Select value={muscle} onChange={(e) => setMuscle(e.target.value)}>
          <option value="">Elige…</option>
          {Object.entries(MUSCLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </Field>
      <Field label="Tipo">
        <Select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Elige…</option>
          <option value="compound">Compuesto (varias articulaciones)</option>
          <option value="isolation">Aislamiento (una articulación)</option>
        </Select>
      </Field>
      <div role="group" aria-label="Material">
        <p className="muted" style={{ margin: "0 0 var(--space-1)" }}>Material</p>
        <div className="row" style={{ flexWrap: "wrap", gap: "var(--space-1)" }}>
          {Object.keys(EQUIPMENT).map((k) => {
            const on = equipment.includes(k);
            return <button type="button" key={k} className={`chip${on ? " on" : ""}`} aria-pressed={on} onClick={() => setEquipment((l) => (on ? l.filter((x) => x !== k) : [...l, k]))}>{label(EQUIPMENT, k)}</button>;
          })}
        </div>
      </div>
      <Field label="Cómo se hace (opcional)"><Textarea value={description} maxLength={1000} onChange={(e) => setDescription(e.target.value)} /></Field>
      <p className="muted" style={{ margin: 0, fontSize: ".8rem" }}>
        De momento solo lo verás tú. Revisaremos el ejercicio para ampliar el catálogo general de TranIA: si lo publicamos, lo verán otras personas, sin tu nombre. No escribas datos personales.
      </p>
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      <div className="row" style={{ gap: "var(--space-2)" }}>
        <Button size="sm" busy={act.busy} disabled={!complete} onClick={() => void create()}>Crear y añadir</Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>Volver</Button>
      </div>
    </div>
  );
}
