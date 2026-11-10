import { useState } from "react";
import { http, type Gym } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Input, Modal, Table } from "../ui";
import { FormBody, Loading, PageHead, useAction } from "./common";

function GymForm({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const [f, setF] = useState({ name: "", slug: "", city: "" });
  const { run, busy, error } = useAction();
  return (
    <Modal title="Nuevo gimnasio" onClose={onClose}>
      <FormBody busy={busy} error={error} onSubmit={async () => { if (await run(() => http.post("/gyms", { name: f.name, slug: f.slug, city: f.city || null }))) { onDone(); onClose(); } }}>
        <Field label="Nombre"><Input required minLength={2} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Identificador (slug)"><Input required pattern="[a-z0-9]+(-[a-z0-9]+)*" title="minúsculas, números y guiones" value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value })} /></Field>
        <Field label="Ciudad"><Input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
      </FormBody>
    </Modal>
  );
}

export default function Gyms() {
  const { setGymId, gymId } = useAuth();
  const { data, error, loading, reload } = useApi<Gym[]>("/gyms");
  const [adding, setAdding] = useState(false);
  const act = useAction();
  return (
    <>
      <PageHead title="Gimnasios" subtitle="Administración de la plataforma" action={<Button icon="plus" onClick={() => setAdding(true)}>Nuevo gimnasio</Button>} />
      <Loading error={error} loading={loading} />
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      <Card flush>{data && <Table rows={data} rowKey={(g) => g.id} empty="Sin gimnasios" columns={[
        { header: "Nombre", cell: (g) => <strong>{g.name}</strong> },
        { header: "Identificador", cell: (g) => <code>{g.slug}</code> },
        { header: "Ciudad", cell: (g) => g.city ?? "—" },
        { header: "Estado", cell: (g) => <Badge tone={g.is_active ? "success" : "neutral"}>{g.is_active ? "Activo" : "Desactivado"}</Badge> },
        { header: "", cell: (g) => (
          <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
            <Button size="sm" variant={gymId === g.id ? "primary" : "secondary"} onClick={() => setGymId(g.id)}>{gymId === g.id ? "Seleccionado" : "Gestionar"}</Button>
            {g.is_active ? <Button size="sm" variant="danger" onClick={async () => { if (confirm(`¿Desactivar ${g.name}? Sus usuarios no podrán acceder.`) && await act.run(() => http.del(`/gyms/${g.id}`))) reload(); }}>Desactivar</Button>
              : <Button size="sm" variant="ghost" onClick={async () => { if (await act.run(() => http.patch(`/gyms/${g.id}`, { is_active: true }))) reload(); }}>Reactivar</Button>}
          </div>) },
      ]} />}</Card>
      {adding && <GymForm onDone={reload} onClose={() => setAdding(false)} />}
    </>
  );
}
