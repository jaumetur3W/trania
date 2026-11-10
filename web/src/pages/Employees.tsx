import { useState } from "react";
import { http, type Employee, type Schedule } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Input, Modal, Table } from "../ui";
import { FormBody, Loading, PageHead, dateTimeFmt, useAction } from "./common";

function EmployeeForm({ employee, onDone, onClose }: { employee?: Employee; onDone: () => void; onClose: () => void }) {
  const [f, setF] = useState({ first_name: employee?.first_name ?? "", last_name: employee?.last_name ?? "", email: employee?.email ?? "", job_title: employee?.job_title ?? "", is_trainer: employee?.is_trainer ?? true, specialties: employee?.specialties.join(", ") ?? "" });
  const { run, busy, error } = useAction();
  const submit = async () => {
    const body = { ...f, email: f.email || null, job_title: f.job_title || null, specialties: f.specialties.split(",").map((s) => s.trim()).filter(Boolean) };
    if (await run(() => (employee ? http.patch(`/employees/${employee.id}`, body) : http.post("/employees", body)))) { onDone(); onClose(); }
  };
  return (
    <Modal title={employee ? "Editar empleado" : "Nuevo empleado"} onClose={onClose}>
      <FormBody onSubmit={submit} busy={busy} error={error}>
        <div className="grid two" style={{ gap: "var(--space-3)" }}>
          <Field label="Nombre"><Input required value={f.first_name} onChange={(e) => setF({ ...f, first_name: e.target.value })} /></Field>
          <Field label="Apellidos"><Input required value={f.last_name} onChange={(e) => setF({ ...f, last_name: e.target.value })} /></Field>
        </div>
        <Field label="Email"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Puesto"><Input value={f.job_title} onChange={(e) => setF({ ...f, job_title: e.target.value })} /></Field>
        <Field label="Especialidades (separadas por comas)"><Input value={f.specialties} onChange={(e) => setF({ ...f, specialties: e.target.value })} /></Field>
        <label className="row"><input type="checkbox" checked={f.is_trainer} onChange={(e) => setF({ ...f, is_trainer: e.target.checked })} /> Es profesor / entrenador</label>
        {employee && employee.is_trainer && !f.is_trainer && <Alert tone="warning">Al dejar de ser entrenador se desasignan sus clientes.</Alert>}
      </FormBody>
    </Modal>
  );
}

function AgendaModal({ e, onClose }: { e: Employee; onClose: () => void }) {
  const { data, error, loading } = useApi<Schedule[]>(`/employees/${e.id}/schedule`);
  return (
    <Modal title={`Agenda · ${e.first_name} ${e.last_name}`} onClose={onClose}>
      <Loading error={error} loading={loading} />
      {data && <Table rows={data} rowKey={(s) => s.id} empty="Sin sesiones próximas" columns={[
        { header: "Horario", cell: (s) => dateTimeFmt(s.starts_at) },
        { header: "Ocupación", numeric: true, cell: (s) => <span className="num">{s.booked_count}/{s.capacity}</span> },
      ]} />}
    </Modal>
  );
}

export default function Employees() {
  const { me, gymId, can } = useAuth();
  const needsGym = me?.role === "SUPERADMIN" && !gymId;
  const { data, error, loading, reload } = useApi<Employee[]>(needsGym ? null : "/employees");
  const [edit, setEdit] = useState<Employee | "new" | null>(null);
  const [agenda, setAgenda] = useState<Employee | null>(null);
  const act = useAction();
  if (needsGym) return <><PageHead title="Equipo" /><Alert tone="info">Elige un gimnasio en la barra superior.</Alert></>;
  const manage = can("employees:manage");
  return (
    <>
      <PageHead title="Equipo" subtitle="Empleados y profesores de clase" action={manage && <Button icon="plus" onClick={() => setEdit("new")}>Nuevo empleado</Button>} />
      <Loading error={error} loading={loading} />
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      <Card flush>{data && <Table rows={data} rowKey={(x) => x.id} empty="Aún no hay empleados" columns={[
        { header: "Nombre", cell: (x) => <strong>{x.first_name} {x.last_name}</strong> },
        { header: "Puesto", cell: (x) => x.job_title ?? "—" },
        { header: "Rol", cell: (x) => (x.is_trainer ? <Badge tone="primary">Profesor</Badge> : <Badge>Personal</Badge>) },
        { header: "Especialidades", cell: (x) => (x.specialties.length ? x.specialties.join(", ") : "—") },
        { header: "", cell: (x) => (
          <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
            {x.is_trainer && <Button size="sm" variant="secondary" icon="calendar" onClick={() => setAgenda(x)}>Agenda</Button>}
            {manage && <Button size="sm" variant="ghost" icon="edit" aria-label={`Editar ${x.first_name}`} onClick={() => setEdit(x)} />}
            {manage && <Button size="sm" variant="ghost" icon="trash" aria-label={`Dar de baja a ${x.first_name}`} onClick={async () => { if (confirm(`¿Dar de baja a ${x.first_name}? Sus clientes quedarán sin asignar.`) && await act.run(() => http.del(`/employees/${x.id}`))) reload(); }} />}
          </div>) },
      ]} />}</Card>
      {edit && <EmployeeForm employee={edit === "new" ? undefined : edit} onDone={reload} onClose={() => setEdit(null)} />}
      {agenda && <AgendaModal e={agenda} onClose={() => setAgenda(null)} />}
    </>
  );
}
