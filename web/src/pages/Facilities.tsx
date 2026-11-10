import { useState } from "react";
import { http, type Equipment, type Room } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Input, Modal, Select, Table } from "../ui";
import { FormBody, Loading, PageHead, useAction } from "./common";

const CATS = { machine: "Máquina", bench: "Banco", barbell: "Barra", dumbbell: "Mancuerna", pulley: "Polea", accessory: "Accesorio", other: "Otro" };
const ST = { available: ["success", "Disponible"], out_of_order: ["danger", "Averiado"], maintenance: ["warning", "Mantenimiento"] } as const;

function RoomForm({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const [f, setF] = useState({ name: "", capacity: "20" });
  const { run, busy, error } = useAction();
  return (
    <Modal title="Nueva sala" onClose={onClose}>
      <FormBody busy={busy} error={error} onSubmit={async () => { if (await run(() => http.post("/rooms", { name: f.name, capacity: Number(f.capacity) }))) { onDone(); onClose(); } }}>
        <Field label="Nombre"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Capacidad"><Input required type="number" min="1" value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} /></Field>
      </FormBody>
    </Modal>
  );
}

function EquipmentForm({ rooms, onDone, onClose }: { rooms: Room[]; onDone: () => void; onClose: () => void }) {
  const [f, setF] = useState({ name: "", category: "machine", room_id: "" });
  const { run, busy, error } = useAction();
  return (
    <Modal title="Nuevo equipo" onClose={onClose}>
      <FormBody busy={busy} error={error} onSubmit={async () => { if (await run(() => http.post("/equipment", { ...f, room_id: f.room_id || null }))) { onDone(); onClose(); } }}>
        <Field label="Nombre"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Tipo"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{Object.entries(CATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Sala"><Select value={f.room_id} onChange={(e) => setF({ ...f, room_id: e.target.value })}><option value="">Sin asignar</option>{rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select></Field>
      </FormBody>
    </Modal>
  );
}

export default function Facilities() {
  const { me, gymId, can } = useAuth();
  const needsGym = me?.role === "SUPERADMIN" && !gymId;
  const rooms = useApi<Room[]>(needsGym ? null : "/rooms");
  const eq = useApi<Equipment[]>(needsGym ? null : "/equipment");
  const [modal, setModal] = useState<"room" | "eq" | null>(null);
  const act = useAction();
  if (needsGym) return <><PageHead title="Instalaciones" /><Alert tone="info">Elige un gimnasio en la barra superior.</Alert></>;
  const room = (id: string | null) => rooms.data?.find((r) => r.id === id)?.name ?? "—";
  const ev = async (id: string, kind: string) => { if (await act.run(() => http.post(`/equipment/${id}/events`, { kind }))) eq.reload(); };
  const manage = can("facilities:manage");
  return (
    <>
      <PageHead title="Instalaciones" subtitle="Salas y equipamiento"
        action={manage && <div className="row"><Button variant="secondary" onClick={() => setModal("room")}>Nueva sala</Button><Button icon="plus" onClick={() => setModal("eq")}>Nuevo equipo</Button></div>} />
      <Loading error={eq.error} loading={eq.loading} />
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      <Card title="Salas" flush>{rooms.data && <Table rows={rooms.data} rowKey={(r) => r.id} empty="Sin salas" columns={[{ header: "Nombre", cell: (r) => <strong>{r.name}</strong> }, { header: "Capacidad", numeric: true, cell: (r) => <span className="num">{r.capacity}</span> }]} />}</Card>
      <Card title="Equipamiento" flush>{eq.data && <Table rows={eq.data} rowKey={(e) => e.id} empty="Sin equipos" columns={[
        { header: "Equipo", cell: (e) => <strong>{e.name}</strong> },
        { header: "Tipo", cell: (e) => CATS[e.category as keyof typeof CATS] },
        { header: "Sala", cell: (e) => room(e.room_id) },
        { header: "Estado", cell: (e) => { const [t, l] = ST[e.status as keyof typeof ST]; return <Badge tone={t}>{l}</Badge>; } },
        { header: "", cell: (e) => manage && (
          <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
            {e.status === "available" ? <><Button size="sm" variant="danger" onClick={() => ev(e.id, "breakdown")}>Avería</Button><Button size="sm" variant="secondary" onClick={() => ev(e.id, "maintenance")}>Mantenimiento</Button></> : <Button size="sm" onClick={() => ev(e.id, "repaired")}>Marcar reparado</Button>}
          </div>) },
      ]} />}</Card>
      {modal === "room" && <RoomForm onDone={rooms.reload} onClose={() => setModal(null)} />}
      {modal === "eq" && <EquipmentForm rooms={rooms.data ?? []} onDone={eq.reload} onClose={() => setModal(null)} />}
    </>
  );
}
