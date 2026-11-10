import { useState } from "react";
import { http, type Employee, type GymClass, type Room, type Schedule } from "../api";
import { Alert, Field, Input, Modal, Select } from "../ui";
import { FormBody, useAction } from "./common";

export const TeacherSelect = ({ trainers, value, onChange, label = "Profesor" }: { trainers: Employee[]; value: string; onChange: (v: string) => void; label?: string }) => (
  <Field label={label}><Select value={value} onChange={(e) => onChange(e.target.value)}><option value="">Sin asignar</option>{trainers.map((t) => <option key={t.id} value={t.id}>{t.first_name} {t.last_name}</option>)}</Select></Field>
);

/** Pasa una fecha ISO a valor de <input type="datetime-local"> en hora local. */
const toLocalInput = (iso: string) => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

export function EditSessionModal({ s, trainers, rooms, onDone, onClose }: { s: Schedule; trainers: Employee[]; rooms: Room[]; onDone: () => void; onClose: () => void }) {
  const [f, setF] = useState({ trainer: s.trainer_id ?? "", room: s.room_id ?? "", cap: String(s.capacity), starts: toLocalInput(s.starts_at) });
  const { run, busy, error } = useAction();
  const submit = async () => {
    const body: Record<string, unknown> = { trainer_id: f.trainer || null, room_id: f.room || null, capacity: Number(f.cap) };
    if (f.starts !== toLocalInput(s.starts_at)) body.starts_at = new Date(f.starts).toISOString();
    if (await run(() => http.patch(`/schedules/${s.id}`, body))) { onDone(); onClose(); }
  };
  return (
    <Modal title="Editar sesión" onClose={onClose}>
      <FormBody onSubmit={submit} busy={busy} error={error}>
        <TeacherSelect trainers={trainers} value={f.trainer} onChange={(v) => setF({ ...f, trainer: v })} />
        <Field label="Sala"><Select value={f.room} onChange={(e) => setF({ ...f, room: e.target.value })}><option value="">Sin sala</option>{rooms.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.capacity})</option>)}</Select></Field>
        <div className="grid two" style={{ gap: "var(--space-3)" }}>
          <Field label="Inicio"><Input type="datetime-local" required value={f.starts} onChange={(e) => setF({ ...f, starts: e.target.value })} /></Field>
          <Field label="Aforo"><Input type="number" min="1" required value={f.cap} onChange={(e) => setF({ ...f, cap: e.target.value })} /></Field>
        </div>
        <Alert tone="info">Si subes el aforo, la lista de espera avanza automáticamente.</Alert>
      </FormBody>
    </Modal>
  );
}

const DAYS = ["L", "M", "X", "J", "V", "S", "D"];

export function RecurringModal({ classes, rooms, trainers, onDone, onClose }: { classes: GymClass[]; rooms: Room[]; trainers: Employee[]; onDone: () => void; onClose: () => void }) {
  const [f, setF] = useState({ class_id: classes[0]?.id ?? "", room: "", trainer: "", days: [] as number[], start: "", weeks: "8", time: "18:00", cap: "" });
  const { run, busy, error } = useAction();
  const [created, setCreated] = useState<number | null>(null);
  const toggle = (d: number) => setF({ ...f, days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d] });
  const submit = async () => {
    const body = { class_id: f.class_id, room_id: f.room || null, trainer_id: f.trainer || null, weekdays: [...f.days].sort(), start_date: f.start, weeks: Number(f.weeks), start_time: `${f.time}:00`, capacity: f.cap ? Number(f.cap) : null };
    if (await run(async () => { const r = await http.post<{ created: number }>("/schedules/recurring", body); setCreated(r.created); })) onDone();
  };
  return (
    <Modal title="Programar clase recurrente" onClose={onClose}>
      {created !== null ? <Alert tone="success">Se han creado {created} sesiones.</Alert> : (
        <FormBody onSubmit={submit} busy={busy || f.days.length === 0} error={error} submitLabel="Crear sesiones">
          <Field label="Clase"><Select value={f.class_id} onChange={(e) => setF({ ...f, class_id: e.target.value })}>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="muted" style={{ fontSize: ".85rem", marginBottom: 6 }}>Días de la semana</legend>
            <div className="row">{DAYS.map((d, i) => <label key={d} className={`badge ${f.days.includes(i) ? "primary" : ""}`} style={{ cursor: "pointer" }}><input type="checkbox" className="sr-only" checked={f.days.includes(i)} onChange={() => toggle(i)} />{d}</label>)}</div>
          </fieldset>
          <div className="grid two" style={{ gap: "var(--space-3)" }}>
            <Field label="Primera semana (fecha)"><Input type="date" required value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field>
            <Field label="Semanas"><Input type="number" min="1" max="26" required value={f.weeks} onChange={(e) => setF({ ...f, weeks: e.target.value })} /></Field>
            <Field label="Hora (local del gimnasio)"><Input type="time" required value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></Field>
            <Field label="Aforo"><Input type="number" min="1" placeholder="Auto" value={f.cap} onChange={(e) => setF({ ...f, cap: e.target.value })} /></Field>
          </div>
          <Field label="Sala"><Select value={f.room} onChange={(e) => setF({ ...f, room: e.target.value })}><option value="">Sin sala</option>{rooms.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.capacity})</option>)}</Select></Field>
          <TeacherSelect trainers={trainers} value={f.trainer} onChange={(v) => setF({ ...f, trainer: v })} label="Profesor (por defecto, el habitual de la clase)" />
          <Alert tone="info">Todo o nada: si una sesión choca con otra (sala o profesor), no se crea ninguna.</Alert>
        </FormBody>
      )}
    </Modal>
  );
}

export function ReassignModal({ cls, trainers, onDone, onClose }: { cls: GymClass; trainers: Employee[]; onDone: () => void; onClose: () => void }) {
  const [t, setT] = useState(cls.default_trainer_id ?? "");
  const { run, busy, error } = useAction();
  return (
    <Modal title={`Profesor de ${cls.name}`} onClose={onClose}>
      <FormBody busy={busy} error={error} onSubmit={async () => { if (await run(() => http.post(`/classes/${cls.id}/reassign-trainer`, { trainer_id: t || null }))) { onDone(); onClose(); } }}>
        <TeacherSelect trainers={trainers} value={t} onChange={setT} label="Profesor habitual" />
        <Alert tone="info">Se aplicará también a todas las sesiones futuras de esta clase.</Alert>
      </FormBody>
    </Modal>
  );
}
