import { useState } from "react";
import { http, type Equipment, type Room } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Input, Modal, Select, Table } from "../ui";
import { EquipmentQrScanModal } from "./EquipmentQrScan";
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

function RenameForm({ title, name, onSave, onDone, onClose }: {
  title: string; name: string; onSave: (name: string) => Promise<unknown>;
  onDone: () => void; onClose: () => void;
}) {
  const [value, setValue] = useState(name);
  const { run, busy, error } = useAction();
  return (
    <Modal title={title} onClose={onClose}>
      <FormBody busy={busy} error={error} onSubmit={async () => {
        if (await run(() => onSave(value.trim()))) { onDone(); onClose(); }
      }}>
        <Field label="Nombre"><Input autoFocus required minLength={1} maxLength={150} value={value}
          onChange={(e) => setValue(e.target.value)} /></Field>
      </FormBody>
    </Modal>
  );
}

export default function Facilities() {
  const { me, gymId, can } = useAuth();
  const needsGym = me?.role === "SUPERADMIN" && !gymId;
  const rooms = useApi<Room[]>(needsGym ? null : "/rooms");
  const eq = useApi<Equipment[]>(needsGym ? null : "/equipment");
  const [modal, setModal] = useState<"room" | "eq" | "qr" | null>(null);
  const [renaming, setRenaming] = useState<{ kind: "room" | "equipment"; id: string; name: string } | null>(null);
  const [equipmentFilters, setEquipmentFilters] = useState({ name: "", category: "", roomId: "" });
  const act = useAction();
  if (needsGym) return <><PageHead title="Instalaciones" /><Alert tone="info">Elige un gimnasio en la barra superior.</Alert></>;
  const room = (id: string | null) => rooms.data?.find((r) => r.id === id)?.name ?? "—";
  const filteredEquipment = (eq.data ?? []).filter((item) => {
    const matchesName = item.name.toLocaleLowerCase().includes(equipmentFilters.name.trim().toLocaleLowerCase());
    const matchesCategory = !equipmentFilters.category || item.category === equipmentFilters.category;
    const matchesRoom = !equipmentFilters.roomId || item.room_id === equipmentFilters.roomId;
    return matchesName && matchesCategory && matchesRoom;
  });
  const ev = async (id: string, kind: string) => { if (await act.run(() => http.post(`/equipment/${id}/events`, { kind }))) eq.reload(); };
  const manage = can("facilities:manage");
  const manageEq = can("equipment:manage");
  return (
    <>
      <PageHead title="Instalaciones" subtitle="Salas y equipamiento"
        action={(manage || manageEq) && <div className="row">{manage && <Button variant="secondary" onClick={() => setModal("room")}>Nueva sala</Button>}{manageEq && <Button variant="secondary" icon="scan" onClick={() => setModal("qr")}>Escanear QR</Button>}{manageEq && <Button icon="plus" onClick={() => setModal("eq")}>Nuevo equipo</Button>}</div>} />
      <Loading error={eq.error} loading={eq.loading} />
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      <Card title="Salas" flush>{rooms.data && <Table rows={rooms.data} rowKey={(r) => r.id} empty="Sin salas" columns={[
        { header: "Nombre", cell: (r) => <div className="row"><strong>{r.name}</strong>{manage && <Button size="sm" variant="ghost" icon="edit" aria-label={`Editar nombre de ${r.name}`} onClick={() => setRenaming({ kind: "room", id: r.id, name: r.name })} />}</div> },
        { header: "Capacidad", numeric: true, cell: (r) => <span className="num">{r.capacity}</span> },
      ]} />}</Card>
      <Card title="Equipamiento" flush>
        <div className="toolbar equipment-filters" aria-label="Filtros de material">
          <Field label="Nombre"><Input aria-label="Filtrar material por nombre" type="search" placeholder="Buscar material" value={equipmentFilters.name}
            onChange={(e) => setEquipmentFilters({ ...equipmentFilters, name: e.target.value })} /></Field>
          <Field label="Tipo"><Select aria-label="Filtrar material por tipo" value={equipmentFilters.category}
            onChange={(e) => setEquipmentFilters({ ...equipmentFilters, category: e.target.value })}>
            <option value="">Todos los tipos</option>{Object.entries(CATS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </Select></Field>
          <Field label="Sala"><Select aria-label="Filtrar material por sala" value={equipmentFilters.roomId}
            onChange={(e) => setEquipmentFilters({ ...equipmentFilters, roomId: e.target.value })}>
            <option value="">Todas las salas</option><option value="unassigned">Sin asignar</option>
            {(rooms.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select></Field>
          {(equipmentFilters.name || equipmentFilters.category || equipmentFilters.roomId) &&
            <Button variant="ghost" onClick={() => setEquipmentFilters({ name: "", category: "", roomId: "" })}>Limpiar filtros</Button>}
        </div>
        {eq.data && <Table rows={filteredEquipment} rowKey={(e) => e.id} empty="No hay material que coincida con los filtros" columns={[
        { header: "Equipo", cell: (e) => <div className="row"><strong>{e.name}</strong>{e.brand && <span className="muted">{e.brand}</span>}{e.info_url && <a href={e.info_url} target="_blank" rel="noopener noreferrer">Cómo se usa</a>}{manageEq && <Button size="sm" variant="ghost" icon="edit" aria-label={`Editar nombre de ${e.name}`} onClick={() => setRenaming({ kind: "equipment", id: e.id, name: e.name })} />}</div> },
        { header: "Tipo", cell: (e) => CATS[e.category as keyof typeof CATS] },
        { header: "Sala", cell: (e) => room(e.room_id) },
        { header: "Estado", cell: (e) => { const [t, l] = ST[e.status as keyof typeof ST]; return <Badge tone={t}>{l}</Badge>; } },
        { header: "", cell: (e) => manageEq && (
          <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
            {e.status === "available" ? <><Button size="sm" variant="danger" onClick={() => ev(e.id, "breakdown")}>Avería</Button><Button size="sm" variant="secondary" onClick={() => ev(e.id, "maintenance")}>Mantenimiento</Button></> : <Button size="sm" onClick={() => ev(e.id, "repaired")}>Marcar reparado</Button>}
          </div>) },
        ]} />}
      </Card>
      {modal === "room" && <RoomForm onDone={rooms.reload} onClose={() => setModal(null)} />}
      {modal === "eq" && <EquipmentForm rooms={rooms.data ?? []} onDone={eq.reload} onClose={() => setModal(null)} />}
      {modal === "qr" && <EquipmentQrScanModal rooms={rooms.data ?? []} onDone={eq.reload} onClose={() => setModal(null)} />}
      {renaming && <RenameForm title={renaming.kind === "room" ? "Editar nombre de sala" : "Editar nombre de equipo"}
        name={renaming.name}
        onSave={(name) => http.patch(`/${renaming.kind === "room" ? "rooms" : "equipment"}/${renaming.id}`, { name })}
        onDone={renaming.kind === "room" ? rooms.reload : eq.reload}
        onClose={() => setRenaming(null)} />}
    </>
  );
}
