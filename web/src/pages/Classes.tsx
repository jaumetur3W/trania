import { useState } from "react";
import { http, type Booking, type Employee, type GymClass, type Member, type Room, type Schedule } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Input, Modal, ProgressBar, Select, Table } from "../ui";
import { EditSessionModal, ReassignModal, RecurringModal, TeacherSelect } from "./ClassTools";
import { FormBody, Loading, PageHead, dateTimeFmt, useAction } from "./common";

function ClassForm({ trainers, onDone, onClose }: { trainers: Employee[]; onDone: () => void; onClose: () => void }) {
  const [f, setF] = useState({ name: "", minutes: "60", cap: "", trainer: "" });
  const { run, busy, error } = useAction();
  const submit = async () => { if (await run(() => http.post("/classes", { name: f.name, duration_minutes: Number(f.minutes), default_capacity: f.cap ? Number(f.cap) : null, default_trainer_id: f.trainer || null }))) { onDone(); onClose(); } };
  return (
    <Modal title="Nueva clase" onClose={onClose}>
      <FormBody onSubmit={submit} busy={busy} error={error}>
        <Field label="Nombre"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid two" style={{ gap: "var(--space-3)" }}>
          <Field label="Duración (min)"><Input type="number" min="5" value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} /></Field>
          <Field label="Aforo por defecto"><Input type="number" min="1" value={f.cap} onChange={(e) => setF({ ...f, cap: e.target.value })} /></Field>
        </div>
        <TeacherSelect trainers={trainers} value={f.trainer} onChange={(v) => setF({ ...f, trainer: v })} label="Profesor habitual" />
      </FormBody>
    </Modal>
  );
}

function SessionForm({ classes, rooms, trainers, onDone, onClose }: { classes: GymClass[]; rooms: Room[]; trainers: Employee[]; onDone: () => void; onClose: () => void }) {
  const [f, setF] = useState({ class_id: classes[0]?.id ?? "", room_id: "", starts: "", cap: "", trainer: "" });
  const { run, busy, error } = useAction();
  const submit = async () => {
    const body = { class_id: f.class_id, room_id: f.room_id || null, starts_at: new Date(f.starts).toISOString(), capacity: f.cap ? Number(f.cap) : null, trainer_id: f.trainer || null };
    if (await run(() => http.post("/schedules", body))) { onDone(); onClose(); }
  };
  return (
    <Modal title="Nueva sesión" onClose={onClose}>
      <FormBody onSubmit={submit} busy={busy} error={error}>
        <Field label="Clase"><Select required value={f.class_id} onChange={(e) => setF({ ...f, class_id: e.target.value })}>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="Sala"><Select value={f.room_id} onChange={(e) => setF({ ...f, room_id: e.target.value })}><option value="">Sin sala</option>{rooms.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.capacity})</option>)}</Select></Field>
        <div className="grid two" style={{ gap: "var(--space-3)" }}>
          <Field label="Inicio"><Input required type="datetime-local" value={f.starts} onChange={(e) => setF({ ...f, starts: e.target.value })} /></Field>
          <Field label="Aforo"><Input type="number" min="1" value={f.cap} onChange={(e) => setF({ ...f, cap: e.target.value })} placeholder="Auto" /></Field>
        </div>
        <TeacherSelect trainers={trainers} value={f.trainer} onChange={(v) => setF({ ...f, trainer: v })} label="Profesor (vacío = el habitual de la clase)" />
      </FormBody>
    </Modal>
  );
}

function BookingsModal({ s, className, onClose, onChange }: { s: Schedule; className: string; onClose: () => void; onChange: () => void }) {
  const { can } = useAuth();
  const bookings = useApi<Booking[]>(`/schedules/${s.id}/bookings`);
  const attendance = useApi<{ member_id: string }[]>(can("attendance:manage") ? `/schedules/${s.id}/attendance` : null);
  const members = useApi<Member[]>("/members?limit=200");
  const [memberId, setMemberId] = useState("");
  const act = useAction();
  const name = (id: string) => { const m = members.data?.find((x) => x.id === id); return m ? `${m.first_name} ${m.last_name}` : id.slice(0, 8); };
  const reload = () => { bookings.reload(); attendance.reload(); onChange(); };
  const attended = new Set(attendance.data?.map((a) => a.member_id));
  return (
    <Modal title={`${className} · ${dateTimeFmt(s.starts_at)}`} onClose={onClose}>
      <div className="row">
        <Select aria-label="Socio" value={memberId} onChange={(e) => setMemberId(e.target.value)} style={{ flex: 1 }}><option value="">Añadir socio…</option>{members.data?.map((m) => <option key={m.id} value={m.id}>{m.first_name} {m.last_name}</option>)}</Select>
        <Button disabled={!memberId || act.busy} onClick={async () => { if (await act.run(() => http.post(`/schedules/${s.id}/bookings`, { member_id: memberId }))) { setMemberId(""); reload(); } }}>Reservar</Button>
      </div>
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      <Loading error={bookings.error} loading={bookings.loading} />
      {bookings.data && <Table rows={bookings.data} rowKey={(b) => b.id} empty="Sin reservas" columns={[
        { header: "Socio", cell: (b) => name(b.member_id) },
        { header: "Estado", cell: (b) => <Badge tone={b.status === "booked" ? "success" : "warning"}>{b.status === "booked" ? "Reservada" : "En espera"}</Badge> },
        { header: "", cell: (b) => (
          <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
            {can("attendance:manage") && b.status === "booked" && (attended.has(b.member_id) ? <Badge tone="primary">Asistió</Badge> :
              <Button size="sm" variant="secondary" icon="check" onClick={async () => { if (await act.run(() => http.post(`/schedules/${s.id}/attendance`, { member_id: b.member_id }))) reload(); }}>Asistencia</Button>)}
            <Button size="sm" variant="ghost" icon="trash" aria-label="Cancelar reserva" onClick={async () => { if (await act.run(() => http.del(`/bookings/${b.id}`))) reload(); }} />
          </div>) },
      ]} />}
    </Modal>
  );
}

export default function Classes() {
  const { me, gymId, can } = useAuth();
  const needsGym = me?.role === "SUPERADMIN" && !gymId;
  const sched = useApi<Schedule[]>(needsGym ? null : "/schedules");
  const classes = useApi<GymClass[]>(needsGym ? null : "/classes");
  const rooms = useApi<Room[]>(needsGym || !can("facilities:read") ? null : "/rooms");
  const trainers = useApi<Employee[]>(needsGym || !can("employees:read") ? null : "/employees?trainers_only=true");
  const [modal, setModal] = useState<"class" | "session" | "recurring" | null>(null);
  const [editing, setEditing] = useState<Schedule | null>(null);
  const [reassign, setReassign] = useState<GymClass | null>(null);
  const [open, setOpen] = useState<Schedule | null>(null);
  const act = useAction();
  if (needsGym) return <><PageHead title="Clases" /><Alert tone="info">Elige un gimnasio en la barra superior.</Alert></>;
  const cname = (id: string) => classes.data?.find((c) => c.id === id)?.name ?? "—";
  const tname = (id: string | null) => { const t = trainers.data?.find((x) => x.id === id); return t ? `${t.first_name} ${t.last_name}` : "—"; };
  const tlist = trainers.data ?? [];
  return (
    <>
      <PageHead title="Clases y reservas" subtitle="Próximas sesiones"
        action={can("classes:manage") && <div className="row"><Button variant="secondary" onClick={() => setModal("class")}>Nueva clase</Button><Button variant="secondary" icon="calendar" disabled={!classes.data?.length} onClick={() => setModal("recurring")}>Recurrente</Button><Button icon="plus" disabled={!classes.data?.length} onClick={() => setModal("session")}>Nueva sesión</Button></div>} />
      <Loading error={sched.error} loading={sched.loading} />
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      <Card flush>
        {sched.data && <Table rows={sched.data} rowKey={(s) => s.id} empty="No hay sesiones programadas" columns={[
          { header: "Clase", cell: (s) => <strong>{cname(s.class_id)}</strong> },
          { header: "Horario", cell: (s) => dateTimeFmt(s.starts_at) },
          { header: "Profesor", cell: (s) => tname(s.trainer_id) },
          { header: "Ocupación", cell: (s) => <div style={{ minWidth: 140 }}><ProgressBar label="Ocupación" value={s.booked_count} max={s.capacity} /><span className="muted" style={{ fontSize: ".78rem" }}>{s.booked_count}/{s.capacity}{s.waitlist_count > 0 && ` · ${s.waitlist_count} en espera`}</span></div> },
          { header: "", cell: (s) => (
            <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
              <Button size="sm" variant="secondary" onClick={() => setOpen(s)}>Reservas</Button>
              {can("classes:manage") && <Button size="sm" variant="ghost" icon="edit" aria-label="Editar sesión" onClick={() => setEditing(s)} />}
              {can("classes:manage") && <Button size="sm" variant="danger" onClick={async () => { if (confirm("¿Cancelar la sesión y sus reservas?") && await act.run(() => http.post(`/schedules/${s.id}/cancel`))) sched.reload(); }}>Cancelar</Button>}
            </div>) },
        ]} />}
      </Card>
      {classes.data && can("classes:manage") && classes.data.length > 0 && (
        <Card title="Clases y profesores" flush>
          <Table rows={classes.data} rowKey={(c) => c.id} columns={[
            { header: "Clase", cell: (c) => <strong>{c.name}</strong> },
            { header: "Profesor habitual", cell: (c) => tname(c.default_trainer_id) },
            { header: "", cell: (c) => <div className="row" style={{ justifyContent: "flex-end" }}><Button size="sm" variant="secondary" onClick={() => setReassign(c)}>Cambiar profesor</Button></div> },
          ]} />
        </Card>
      )}
      {modal === "class" && <ClassForm trainers={tlist} onDone={classes.reload} onClose={() => setModal(null)} />}
      {modal === "session" && classes.data && <SessionForm classes={classes.data} rooms={rooms.data ?? []} trainers={tlist} onDone={sched.reload} onClose={() => setModal(null)} />}
      {modal === "recurring" && classes.data && <RecurringModal classes={classes.data} rooms={rooms.data ?? []} trainers={tlist} onDone={sched.reload} onClose={() => setModal(null)} />}
      {editing && <EditSessionModal s={editing} trainers={tlist} rooms={rooms.data ?? []} onDone={sched.reload} onClose={() => setEditing(null)} />}
      {reassign && <ReassignModal cls={reassign} trainers={tlist} onDone={() => { classes.reload(); sched.reload(); }} onClose={() => setReassign(null)} />}
      {open && <BookingsModal s={open} className={cname(open.class_id)} onClose={() => setOpen(null)} onChange={sched.reload} />}
    </>
  );
}
