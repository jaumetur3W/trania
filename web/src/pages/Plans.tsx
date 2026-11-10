import { useState } from "react";
import { http, type Member, type Membership, type Plan, type PlanCategory } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Input, Modal, Select, Table, money } from "../ui";
import { FormBody, Loading, PageHead, dateFmt, useAction } from "./common";

function PlanForm({ plan, onDone, onClose }: { plan?: Plan; onDone: () => void; onClose: () => void }) {
  const [f, setF] = useState({ name: plan?.name ?? "", price: plan ? String(plan.price_cents / 100) : "", days: String(plan?.duration_days ?? 30), description: plan?.description ?? "", category: (plan?.category ?? "access") as PlanCategory });
  const { run, busy, error } = useAction();
  const submit = async () => {
    const body = { name: f.name, description: f.description || null, price_cents: Math.round(Number(f.price) * 100), duration_days: Number(f.days), ...(plan ? {} : { category: f.category }) };
    if (await run(() => (plan ? http.patch(`/plans/${plan.id}`, body) : http.post("/plans", body)))) { onDone(); onClose(); }
  };
  return (
    <Modal title={plan ? "Editar tarifa" : "Nueva tarifa"} onClose={onClose}>
      <FormBody onSubmit={submit} busy={busy} error={error}>
        <Field label="Nombre"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid two" style={{ gap: "var(--space-3)" }}>
          <Field label="Precio (€)"><Input required type="number" min="0" step="0.01" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
          <Field label="Duración (días)"><Input required type="number" min="1" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} /></Field>
        </div>
          <p className="muted">En una tarifa de varios meses, indica el precio total del periodo completo. El socio verá el ahorro frente a la tarifa de 30 días cuando corresponda.</p>
          {!plan && <Field label="Tipo de suscripción"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as PlanCategory })}>{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>}
        <Field label="Descripción"><Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        {plan && <Alert tone="info">Cambiar el precio no afecta a las membresías ya contratadas.</Alert>}
      </FormBody>
    </Modal>
  );
}

function AssignForm({ plans, onDone, onClose }: { plans: Plan[]; onDone: () => void; onClose: () => void }) {
  const members = useApi<Member[]>("/members?status=active&limit=200");
  const [memberId, setMemberId] = useState("");
  const [planId, setPlanId] = useState(plans[0]?.id ?? "");
  const { run, busy, error } = useAction();
  const submit = async () => { if (await run(() => http.post("/memberships", { member_id: memberId, plan_id: planId }))) { onDone(); onClose(); } };
  return (
    <Modal title="Contratar membresía" onClose={onClose}>
      <FormBody onSubmit={submit} busy={busy} error={error} submitLabel="Contratar">
        <Field label="Socio"><Select required value={memberId} onChange={(e) => setMemberId(e.target.value)}><option value="">Selecciona…</option>{members.data?.map((m) => <option key={m.id} value={m.id}>{m.first_name} {m.last_name}</option>)}</Select></Field>
        <Field label="Tarifa"><Select required value={planId} onChange={(e) => setPlanId(e.target.value)}>{plans.map((p) => <option key={p.id} value={p.id}>{p.name} · {money(p.price_cents, p.currency)}</option>)}</Select></Field>
      </FormBody>
    </Modal>
  );
}

export const CATEGORY: Record<PlanCategory, string> = { access: "Acceso al gimnasio", classes: "Bono de clases", addon: "Extra" };
const MS_TONE = { active: "success", upcoming: "info", cancelling: "warning", expired: "warning", cancelled: "neutral" } as const;
const MS_LABEL = { active: "Vigente", upcoming: "Próxima", cancelling: "Baja programada", expired: "Caducada", cancelled: "Cancelada" } as const;

export default function Plans() {
  const { me, gymId, can } = useAuth();
  const needsGym = me?.role === "SUPERADMIN" && !gymId;
  const plans = useApi<Plan[]>(needsGym ? null : "/plans?include_inactive=true");
  const ms = useApi<Membership[]>(needsGym || !can("memberships:read") ? null : "/memberships?limit=100");
  const members = useApi<Member[]>(needsGym || !can("members:read") ? null : "/members?limit=200");
  const [edit, setEdit] = useState<Plan | "new" | null>(null);
  const [assign, setAssign] = useState(false);
  const act = useAction();
  if (needsGym) return <><PageHead title="Membresías" /><Alert tone="info">Elige un gimnasio en la barra superior.</Alert></>;
  const name = (id: string) => { const m = members.data?.find((x) => x.id === id); return m ? `${m.first_name} ${m.last_name}` : "—"; };
  const planName = (id: string) => plans.data?.find((p) => p.id === id)?.name ?? "—";
  const reloadAll = () => { plans.reload(); ms.reload(); };
  return (
    <>
      <PageHead title="Membresías" subtitle="Tarifas y contrataciones"
        action={<div className="row">
          {can("memberships:manage") && <Button variant="secondary" icon="tag" onClick={() => setAssign(true)} disabled={!plans.data?.some((p) => p.is_active)}>Contratar</Button>}
          {can("plans:manage") && <Button icon="plus" onClick={() => setEdit("new")}>Nueva tarifa</Button>}
        </div>} />
      <Loading error={plans.error} loading={plans.loading} />
      <div className="grid kpis">
        {plans.data?.map((p) => (
          <Card key={p.id}>
            <div className="row between"><h3>{p.name}</h3>{!p.is_active ? <Badge>Desactivada</Badge> : <Badge tone="info">{CATEGORY[p.category]}</Badge>}</div>
            <div className="stat"><div className="value" style={{ color: "var(--color-primary)" }}>{money(p.price_cents, p.currency)}</div><div className="hint">{p.duration_days} días</div></div>
            {can("plans:manage") && <div className="row" style={{ marginTop: "var(--space-3)" }}>
              <Button size="sm" variant="secondary" icon="edit" onClick={() => setEdit(p)}>Editar</Button>
              {p.is_active && <Button size="sm" variant="ghost" onClick={async () => { if (await act.run(() => http.del(`/plans/${p.id}`))) plans.reload(); }}>Desactivar</Button>}
            </div>}
          </Card>
        ))}
      </div>
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      {can("memberships:read") && (
        <Card title="Contrataciones" flush>
          {ms.data && <Table rows={ms.data} rowKey={(m) => m.id} empty="Aún no hay membresías" columns={[
            { header: "Socio", cell: (m) => name(m.member_id) },
            { header: "Tarifa", cell: (m) => <>{planName(m.plan_id)} <Badge tone="info">{CATEGORY[m.category]}</Badge></> },
            { header: "Periodo", cell: (m) => `${dateFmt(m.start_date)} – ${dateFmt(m.end_date)}` },
            { header: "Estado", cell: (m) => <Badge tone={MS_TONE[m.status as keyof typeof MS_TONE]}>{MS_LABEL[m.status as keyof typeof MS_LABEL]}</Badge> },
            { header: "Precio", numeric: true, cell: (m) => <span className="num">{money(m.price_cents, m.currency)}</span> },
            { header: "", cell: (m) => can("memberships:manage") && m.status !== "cancelled" && (
              <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
                <Button size="sm" variant="secondary" onClick={async () => { if (await act.run(() => http.post(`/memberships/${m.id}/renew`))) reloadAll(); }}>Renovar</Button>
                <Button size="sm" variant="danger" onClick={async () => { if (confirm("¿Cancelar esta membresía?") && await act.run(() => http.post(`/memberships/${m.id}/cancel`))) reloadAll(); }}>Cancelar</Button>
              </div>) },
          ]} />}
        </Card>
      )}
      {edit && <PlanForm plan={edit === "new" ? undefined : edit} onDone={plans.reload} onClose={() => setEdit(null)} />}
      {assign && plans.data && <AssignForm plans={plans.data.filter((p) => p.is_active)} onDone={reloadAll} onClose={() => setAssign(false)} />}
    </>
  );
}
