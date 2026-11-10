import { useState } from "react";
import { http, type Member, type Payment } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Input, Modal, Select, StatCard, Table, money } from "../ui";
import { FormBody, Loading, PageHead, dateTimeFmt, useAction } from "./common";

interface Revenue { paid_cents: number; refunded_cents: number; net_cents: number; pending_cents: number; payments_count: number }
const METHODS = { cash: "Efectivo", card: "Tarjeta (externa)", transfer: "Transferencia", other: "Otro" };
const TONE = { paid: "success", pending: "warning", failed: "danger" } as const;
const LABEL = { paid: "Cobrado", pending: "Pendiente", failed: "Fallido" } as const;

function PaymentForm({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const members = useApi<Member[]>("/members?limit=200");
  const [f, setF] = useState({ member_id: "", amount: "", method: "cash", concept: "", paid: true });
  const { run, busy, error } = useAction();
  const submit = async () => {
    const body = { member_id: f.member_id, amount_cents: Math.round(Number(f.amount) * 100), method: f.method, concept: f.concept || null, mark_paid: f.paid };
    if (await run(() => http.post("/payments", body))) { onDone(); onClose(); }
  };
  return (
    <Modal title="Registrar pago" onClose={onClose}>
      <FormBody onSubmit={submit} busy={busy} error={error}>
        <Field label="Socio"><Select required value={f.member_id} onChange={(e) => setF({ ...f, member_id: e.target.value })}><option value="">Selecciona…</option>{members.data?.map((m) => <option key={m.id} value={m.id}>{m.first_name} {m.last_name}</option>)}</Select></Field>
        <div className="grid two" style={{ gap: "var(--space-3)" }}>
          <Field label="Importe (€)"><Input required type="number" min="0.01" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label="Método"><Select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{Object.entries(METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        </div>
        <Field label="Concepto"><Input value={f.concept} onChange={(e) => setF({ ...f, concept: e.target.value })} /></Field>
        <label className="row"><input type="checkbox" checked={f.paid} onChange={(e) => setF({ ...f, paid: e.target.checked })} /> Marcar como cobrado</label>
        <Alert tone="info">TranIA no almacena datos de tarjeta: solo se registra el cobro realizado.</Alert>
      </FormBody>
    </Modal>
  );
}

export default function Payments() {
  const { me, gymId, can } = useAuth();
  const needsGym = me?.role === "SUPERADMIN" && !gymId;
  const pays = useApi<Payment[]>(needsGym ? null : "/payments?limit=100");
  const rev = useApi<Revenue>(needsGym || !can("reports:read") ? null : "/reports/revenue");
  const members = useApi<Member[]>(needsGym ? null : "/members?limit=200");
  const [adding, setAdding] = useState(false);
  const act = useAction();
  if (needsGym) return <><PageHead title="Pagos" /><Alert tone="info">Elige un gimnasio en la barra superior.</Alert></>;
  const name = (id: string) => { const m = members.data?.find((x) => x.id === id); return m ? `${m.first_name} ${m.last_name}` : "—"; };
  const reload = () => { pays.reload(); rev.reload(); };
  const doit = async (fn: () => Promise<unknown>) => { if (await act.run(fn)) reload(); };
  return (
    <>
      <PageHead title="Pagos" subtitle="Cobros, devoluciones y facturación (mes en curso)"
        action={can("payments:manage") && <Button icon="plus" onClick={() => setAdding(true)}>Registrar pago</Button>} />
      {rev.data && <div className="grid kpis">
        <StatCard tone="accent" label="Cobrado" value={money(rev.data.paid_cents)} hint={`${rev.data.payments_count} pagos`} />
        <StatCard label="Devuelto" value={money(rev.data.refunded_cents)} />
        <StatCard tone="info" label="Neto" value={money(rev.data.net_cents)} />
        <StatCard label="Pendiente de cobro" value={money(rev.data.pending_cents)} />
      </div>}
      <Loading error={pays.error} loading={pays.loading} />
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      <Card flush>
        {pays.data && <Table rows={pays.data} rowKey={(p) => p.id} empty="Aún no hay pagos" columns={[
          { header: "Fecha", cell: (p) => dateTimeFmt(p.created_at) },
          { header: "Socio", cell: (p) => name(p.member_id) },
          { header: "Método", cell: (p) => METHODS[p.method as keyof typeof METHODS] },
          { header: "Estado", cell: (p) => <Badge tone={TONE[p.status as keyof typeof TONE]}>{LABEL[p.status as keyof typeof LABEL]}</Badge> },
          { header: "Importe", numeric: true, cell: (p) => <span className="num">{money(p.amount_cents, p.currency)}{p.refunded_cents > 0 && <span className="muted"> (−{money(p.refunded_cents, p.currency)})</span>}</span> },
          { header: "", cell: (p) => can("payments:manage") && (
            <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap" }}>
              {p.status === "pending" && <Button size="sm" onClick={() => doit(() => http.post(`/payments/${p.id}/pay`))}>Cobrar</Button>}
              {p.status === "paid" && p.refunded_cents < p.amount_cents && <Button size="sm" variant="danger" onClick={() => { if (confirm("¿Devolver el importe restante?")) void doit(() => http.post(`/payments/${p.id}/refund`)); }}>Devolver</Button>}
              {p.status === "paid" && <Button size="sm" variant="secondary" onClick={() => doit(() => http.post(`/payments/${p.id}/invoice`))}>Facturar</Button>}
            </div>) },
        ]} />}
      </Card>
      {adding && <PaymentForm onDone={reload} onClose={() => setAdding(false)} />}
    </>
  );
}
