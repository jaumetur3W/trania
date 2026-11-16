import { useState } from "react";
import { http, type Gym, type GymSubscriptionDetail } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Input, Modal, Select, Table } from "../ui";
import { FormBody, Loading, PageHead, dateFmt, useAction } from "./common";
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

function SuperadminSubscriptionModal({
  gym,
  onDone,
  onClose,
}: {
  gym: Gym;
  onDone: () => void;
  onClose: () => void;
}) {
  const sub = useApi<GymSubscriptionDetail>(`/gyms/${gym.id}/subscription`);
  const [tier, setTier] = useState<string>(gym.plan_tier ?? "free");
  const [status, setStatus] = useState<string>(gym.plan_status ?? "active");
  const [expiresAt, setExpiresAt] = useState<string>(
    gym.plan_expires_at ? gym.plan_expires_at.slice(0, 10) : ""
  );
  const [notes, setNotes] = useState<string>("");
  const { run, busy, error } = useAction();

  return (
    <Modal title={`Suscripción SaaS: ${gym.name}`} onClose={onClose}>
      <Loading loading={sub.loading} error={sub.error} />
      <FormBody
        busy={busy}
        error={error}
        submitLabel="Guardar cambios de suscripción"
        onSubmit={async () => {
          const payload = {
            plan_tier: tier,
            plan_status: status,
            plan_expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
            notes: notes.trim() || undefined,
          };
          if (await run(() => http.patch(`/gyms/${gym.id}/plan-tier`, payload))) {
            onDone();
            onClose();
          }
        }}
      >
        <div className="grid two" style={{ gap: "var(--space-3)" }}>
          <Field label="Nivel de Plan (SaaS)">
            <Select value={tier} onChange={(e) => setTier(e.target.value)}>
              <option value="free">FREE (Básico, hasta 50 socios)</option>
              <option value="solo">SOLO (Entrenador personal, hasta 30 clientes - 35 €/mes)</option>
              <option value="pro">PRO (IA + Wellness, hasta 250 socios - 49 €/mes)</option>
              <option value="elite">ELITE (Ilimitado + White Label - 99 €/mes)</option>
            </Select>
          </Field>
          <Field label="Estado de suscripción">
            <Select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="active">Activa (active)</option>
              <option value="trial">Prueba / Promoción (trial)</option>
              <option value="past_due">Pago pendiente (past_due)</option>
              <option value="cancelled">Cancelada (cancelled)</option>
            </Select>
          </Field>
        </div>

        <Field label="Fecha de expiración o fin de promoción (opcional)">
          <Input
            type="date"
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
          />
        </Field>

        <Field label="Motivo o notas del cambio (auditoría)">
          <Input
            placeholder="Ej: Promoción de apertura 6 meses / Asignación manual"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>

        {sub.data && sub.data.history && sub.data.history.length > 0 && (
          <div style={{ marginTop: "var(--space-3)" }}>
            <h4 style={{ margin: "8px 0" }}>Historial de cambios de plan</h4>
            <div style={{ maxHeight: 150, overflowY: "auto", fontSize: ".82rem" }}>
              <Table
                rows={sub.data.history}
                rowKey={(h) => h.id}
                columns={[
                  { header: "Fecha", cell: (h) => dateFmt(h.created_at) },
                  { header: "Cambio", cell: (h) => `${h.from_tier.toUpperCase()} → ${h.to_tier.toUpperCase()}` },
                  { header: "Motivo", cell: (h) => h.reason },
                  { header: "Notas", cell: (h) => h.notes ?? "—" },
                ]}
              />
            </div>
          </div>
        )}

        {sub.data && sub.data.invoices && sub.data.invoices.length > 0 && (
          <div style={{ marginTop: "var(--space-3)" }}>
            <h4 style={{ margin: "8px 0" }}>Facturas SaaS registradas</h4>
            <div style={{ maxHeight: 150, overflowY: "auto", fontSize: ".82rem" }}>
              <Table
                rows={sub.data.invoices}
                rowKey={(inv) => inv.id}
                columns={[
                  { header: "Nº Factura", cell: (inv) => inv.number },
                  { header: "Fecha", cell: (inv) => dateFmt(inv.created_at) },
                  { header: "Importe", cell: (inv) => `${(inv.amount_cents / 100).toFixed(2)} ${inv.currency}` },
                  { header: "Estado", cell: (inv) => <Badge tone={inv.status === "paid" ? "success" : "warning"}>{inv.status}</Badge> },
                ]}
              />
            </div>
          </div>
        )}
      </FormBody>
    </Modal>
  );
}

export default function Gyms() {
  const { setGymId, gymId } = useAuth();
  const { data, error, loading, reload } = useApi<Gym[]>("/gyms");
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<Gym | null>(null);
  const [subGym, setSubGym] = useState<Gym | null>(null);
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
        { header: "Plan SaaS", cell: (g) => (
          <Badge tone={g.plan_tier === "elite" ? "accent" : g.plan_tier === "pro" ? "primary" : "neutral"}>
            {(g.plan_tier || "free").toUpperCase()}
          </Badge>
        ) },
        { header: "Ciudad", cell: (g) => g.city ?? "—" },
        { header: "Estado", cell: (g) => <Badge tone={g.is_active ? "success" : "neutral"}>{g.is_active ? "Activo" : "Desactivado"}</Badge> },
        { header: "", cell: (g) => (
          <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap", gap: 6 }}>
            <Button size="sm" variant="ghost" icon="tag" aria-label={`Suscripción SaaS de ${g.name}`} title="Gestionar suscripción y plan SaaS" onClick={() => setSubGym(g)}>Plan</Button>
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
      {subGym && <SuperadminSubscriptionModal gym={subGym} onDone={reload} onClose={() => setSubGym(null)} />}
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
