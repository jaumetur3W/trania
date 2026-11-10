import { useState } from "react";
import { http, type Gym } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Input, Modal, Table } from "../ui";
import { FormBody, Loading, PageHead, useAction } from "./common";
import GymOnboardingWizard from "./GymOnboardingWizard";

function GymForm({ onCreated, onClose }: { onCreated: (gym: Gym) => void; onClose: () => void }) {
  const [f, setF] = useState({
    name: "", city: "", admin_password: "", additional_rooms: "", pulleys: "", benches: "", barbells: "",
    dumbbells: "", machines: "", accessories: "",
  });
  const { run, busy, error } = useAction();
  const counts = [
    ["additional_rooms", "Salas adicionales"],
    ["pulleys", "Poleas"],
    ["benches", "Bancos"],
    ["barbells", "Barras"],
    ["dumbbells", "Mancuernas"],
    ["machines", "Máquinas"],
    ["accessories", "Accesorios"],
  ] as const;

  const normalizedSlug = f.name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "gimnasio";

  return (
    <Modal title="Nuevo gimnasio" onClose={onClose}>
      <FormBody busy={busy} error={error} onSubmit={async () => {
        const body = Object.fromEntries(counts.map(([key]) => [key, Number(f[key]) || 0]));
        let created: Gym | null = null;
        const ok = await run(async () => {
          created = await http.post<Gym>("/gyms", {
            name: f.name,
            city: f.city || null,
            admin_password: f.admin_password || undefined,
            ...body,
          });
        });
        if (ok && created) {
          onCreated(created);
          onClose();
        }
      }}>
        <Field label="Nombre"><Input required minLength={2} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <p className="muted">El identificador se generará automáticamente a partir del nombre.</p>
        <Field label="Ciudad"><Input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>

        <section className="gym-setup">
          <h3>Unidades mínimas del gimnasio</h3>
          <p className="muted" style={{ margin: "2px 0 8px" }}>
            Se crearán automáticamente la <strong>Sala principal</strong> y la cuenta de <strong>Administrador</strong>:
          </p>
          <div style={{ background: "var(--color-surface-raised)", padding: "var(--space-3)", borderRadius: "var(--radius-md)", marginBottom: "var(--space-3)" }}>
            <span className="muted" style={{ fontSize: ".8rem" }}>Cuenta de administrador:</span>
            <p style={{ margin: "2px 0 0" }}><code>admin@{normalizedSlug}.trania</code></p>
          </div>
          <Field label="Contraseña del administrador inicial (mín. 12 caracteres)">
            <Input
              type="password"
              minLength={12}
              placeholder="Introduce la contraseña del administrador"
              value={f.admin_password}
              onChange={(e) => setF({ ...f, admin_password: e.target.value })}
              autoComplete="new-password"
            />
          </Field>
        </section>

        <section className="gym-setup">
          <h3>Salas y equipamiento adicional</h3>
          <p className="muted">Se creará una sala principal automáticamente. Los demás campos son opcionales.</p>
          <div className="grid gym-counts">
            {counts.map(([key, label]) => (
              <Field key={key} label={label}>
                <Input type="number" min="0" max="100" step="1" placeholder="0" value={f[key]}
                  onChange={(e) => setF({ ...f, [key]: e.target.value })} />
              </Field>
            ))}
          </div>
        </section>
      </FormBody>
    </Modal>
  );
}

function RenameGymForm({ gym, onDone, onClose }: { gym: Gym; onDone: () => void; onClose: () => void }) {
  const [name, setName] = useState(gym.name);
  const { run, busy, error } = useAction();
  return (
    <Modal title="Editar nombre del gimnasio" onClose={onClose}>
      <FormBody busy={busy} error={error} onSubmit={async () => {
        if (await run(() => http.patch(`/gyms/${gym.id}`, { name: name.trim() }))) { onDone(); onClose(); }
      }}>
        <Field label="Nombre"><Input autoFocus required minLength={2} maxLength={150} value={name}
          onChange={(e) => setName(e.target.value)} /></Field>
      </FormBody>
    </Modal>
  );
}

export default function Gyms() {
  const { setGymId, gymId } = useAuth();
  const { data, error, loading, reload } = useApi<Gym[]>("/gyms");
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<Gym | null>(null);
  const [wizardGym, setWizardGym] = useState<Gym | null>(null);
  const act = useAction();
  return (
    <>
      <PageHead title="Gimnasios" subtitle="Administración de la plataforma" action={<Button icon="plus" onClick={() => setAdding(true)}>Nuevo gimnasio</Button>} />
      <Loading error={error} loading={loading} />
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      <Card flush>{data && <Table rows={data} rowKey={(g) => g.id} empty="Sin gimnasios" columns={[
        { header: "Nombre", cell: (g) => <div className="row"><strong>{g.name}</strong>
          <Button size="sm" variant="ghost" icon="edit" aria-label={`Editar nombre de ${g.name}`} onClick={() => setRenaming(g)} />
        </div> },
        { header: "Identificador", cell: (g) => <code>{g.slug}</code> },
        { header: "Administrador", cell: (g) => <code style={{ fontSize: ".82rem" }}>{g.admin_email || `admin@${g.slug}.trania`}</code> },
        { header: "Ciudad", cell: (g) => g.city ?? "—" },
        { header: "Estado", cell: (g) => <Badge tone={g.is_active ? "success" : "neutral"}>{g.is_active ? "Activo" : "Desactivado"}</Badge> },
        { header: "", cell: (g) => (
          <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
            <Button size="sm" variant="ghost" icon="wrench" aria-label={`Asistente guiado de ${g.name}`} title="Asistente guiado de configuración" onClick={() => { setGymId(g.id); setWizardGym(g); }}>Asistente</Button>
            <Button size="sm" variant={gymId === g.id ? "primary" : "secondary"} onClick={() => setGymId(g.id)}>{gymId === g.id ? "Seleccionado" : "Gestionar"}</Button>
            {g.is_active ? <Button size="sm" variant="danger" onClick={async () => { if (confirm(`¿Desactivar ${g.name}? Sus usuarios no podrán acceder.`) && await act.run(() => http.del(`/gyms/${g.id}`))) reload(); }}>Desactivar</Button>
              : <Button size="sm" variant="ghost" onClick={async () => { if (await act.run(() => http.patch(`/gyms/${g.id}`, { is_active: true }))) reload(); }}>Reactivar</Button>}
          </div>) },
      ]} />}</Card>
      {adding && (
        <GymForm
          onCreated={(newGym) => {
            reload();
            setGymId(newGym.id);
            setWizardGym(newGym);
          }}
          onClose={() => setAdding(false)}
        />
      )}
      {renaming && <RenameGymForm gym={renaming} onDone={reload} onClose={() => setRenaming(null)} />}
      {wizardGym && (
        <GymOnboardingWizard
          gym={wizardGym}
          onClose={() => setWizardGym(null)}
          onComplete={() => {
            reload();
            setWizardGym(null);
          }}
        />
      )}
    </>
  );
}
