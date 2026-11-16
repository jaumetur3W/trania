import { useState } from "react";
import { http, openInvoicePrint, type Gym, type Invoice, type InvoiceDetail, type Member, type Payment } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Input, Modal, Select, StatCard, Table, money } from "../ui";
import { FormBody, Loading, PageHead, dateTimeFmt, useAction } from "./common";

interface Revenue { paid_cents: number; refunded_cents: number; net_cents: number; pending_cents: number; payments_count: number }
const METHODS = { cash: "Efectivo", card: "Tarjeta (externa)", transfer: "Transferencia", other: "Otro" };
const TONE = { paid: "success", pending: "warning", failed: "danger" } as const;
const LABEL = { paid: "Cobrado", pending: "Pendiente", failed: "Fallido" } as const;

function InvoicePreviewModal({ invoiceId, onClose }: { invoiceId: string; onClose: () => void }) {
  const inv = useApi<InvoiceDetail>(`/invoices/${invoiceId}`);
  const [printing, setPrinting] = useState(false);
  const handlePrint = async () => {
    try {
      setPrinting(true);
      await openInvoicePrint(invoiceId);
    } finally {
      setPrinting(false);
    }
  };
  return (
    <Modal title={inv.data ? `Factura ${inv.data.number}` : "Factura"} onClose={onClose}>
      <Loading error={inv.error} loading={inv.loading} />
      {inv.data && (
        <div className="stack" style={{ gap: "var(--space-3)" }}>
          <div className="row between" style={{ alignItems: "flex-start", flexWrap: "wrap", gap: "var(--space-2)" }}>
            <div>
              <strong style={{ fontSize: "1.1rem" }}>{inv.data.gym_legal_name || inv.data.gym_name}</strong>
              <p className="muted" style={{ margin: "2px 0 0 0", fontSize: "0.85rem" }}>
                NIF/CIF: {inv.data.gym_tax_id || "—"} · {inv.data.gym_city || "España"}
              </p>
            </div>
            <div style={{ textAlign: "right" }}>
              <Badge tone="success">Cobrada</Badge>
              <p className="muted" style={{ margin: "4px 0 0 0", fontSize: "0.85rem" }}>
                {dateTimeFmt(inv.data.issued_at)}
              </p>
            </div>
          </div>

          <div style={{ padding: "12px", background: "var(--color-surface-raised)", borderRadius: "var(--radius-md)", border: "1px solid var(--color-border)" }}>
            <span className="muted" style={{ fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 600 }}>Destinatario</span>
            <p style={{ margin: "2px 0 0 0", fontWeight: 600 }}>{inv.data.customer_name}</p>
            {inv.data.customer_tax_id && <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>NIF/DNI: {inv.data.customer_tax_id}</p>}
          </div>

          <div className="stack" style={{ gap: "var(--space-2)" }}>
            <div className="row between">
              <span>{inv.data.concept}</span>
              <span className="num">{money(inv.data.subtotal_cents, inv.data.currency)}</span>
            </div>
            <div className="row between muted" style={{ fontSize: "0.9rem" }}>
              <span>IVA ({inv.data.tax_rate_bp / 100}%):</span>
              <span className="num">{money(inv.data.tax_cents, inv.data.currency)}</span>
            </div>
            <div className="row between" style={{ fontWeight: 700, fontSize: "1.1rem", borderTop: "1px solid var(--color-border)", paddingTop: 8 }}>
              <span>Total factura:</span>
              <span className="num" style={{ color: "var(--color-primary)" }}>{money(inv.data.total_cents, inv.data.currency)}</span>
            </div>
          </div>

          <div className="row" style={{ justifyContent: "flex-end", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
            <Button variant="secondary" onClick={onClose}>Cerrar</Button>
            <Button icon="printer" disabled={printing} onClick={handlePrint}>
              {printing ? "Abriendo..." : "Imprimir / Guardar en PDF"}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function InvoiceIssueModal({ payment, onDone, onClose }: { payment: Payment; onDone: (invId: string) => void; onClose: () => void }) {
  const [taxId, setTaxId] = useState("");
  const [taxRate, setTaxRate] = useState("2100");
  const { run, busy, error } = useAction();
  const submit = async () => {
    let createdId: string | null = null;
    const ok = await run(async () => {
      const inv = await http.post<Invoice>(`/payments/${payment.id}/invoice`, {
        customer_tax_id: taxId.trim() || null,
        tax_rate_bp: Number(taxRate) || 0,
      });
      createdId = inv.id;
    });
    if (ok && createdId) {
      onDone(createdId);
    }
  };
  return (
    <Modal title="Emitir factura oficial" onClose={onClose}>
      <FormBody onSubmit={submit} busy={busy} error={error}>
        <p className="muted" style={{ margin: 0 }}>
          Se generará una factura numerada correlativa conforme al RD 1619/2012 para el cobro de {money(payment.amount_cents, payment.currency)}.
        </p>
        <Field label="NIF / CIF del cliente (opcional)">
          <Input placeholder="Ej. 12345678Z" value={taxId} onChange={(e) => setTaxId(e.target.value)} />
        </Field>
        <Field label="Tipo de gravamen (IVA)">
          <Select value={taxRate} onChange={(e) => setTaxRate(e.target.value)}>
            <option value="2100">IVA General 21%</option>
            <option value="1000">IVA Reducido 10%</option>
            <option value="0">Exento de IVA (0%)</option>
          </Select>
        </Field>
        <div className="row" style={{ justifyContent: "flex-end", gap: "var(--space-2)" }}>
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" disabled={busy}>Emitir y ver factura</Button>
        </div>
      </FormBody>
    </Modal>
  );
}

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
  const invoices = useApi<Invoice[]>(needsGym ? null : "/invoices?limit=100");
  const rev = useApi<Revenue>(needsGym || !can("reports:read") ? null : "/reports/revenue");
  const members = useApi<Member[]>(needsGym ? null : "/members?limit=200");
  const gym = useApi<Gym>(needsGym || !gymId ? null : `/gyms/${gymId}`);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [tab, setTab] = useState<"payments" | "invoices">("payments");
  const [adding, setAdding] = useState(false);
  const [invoicingPay, setInvoicingPay] = useState<Payment | null>(null);
  const [previewInvId, setPreviewInvId] = useState<string | null>(null);
  const act = useAction();
  if (needsGym) return <><PageHead title="Pagos" /><Alert tone="info">Elige un gimnasio en la barra superior.</Alert></>;
  const name = (id: string) => { const m = members.data?.find((x) => x.id === id); return m ? `${m.first_name} ${m.last_name}` : "—"; };
  const reload = () => { pays.reload(); invoices.reload(); rev.reload(); };
  const doit = async (fn: () => Promise<unknown>) => { if (await act.run(fn)) reload(); };

  // Mapeo payment_id -> invoice_id
  const invByPayment = new Map<string, string>();
  for (const inv of invoices.data ?? []) {
    invByPayment.set(inv.payment_id, inv.id);
  }

  return (
    <>
      <PageHead title="Pagos y facturación" subtitle="Cobros, devoluciones y facturas legales imprimibles"
        action={
          <div className="row" style={{ gap: "var(--space-2)" }}>
            {can("payments:manage") && <Button icon="plus" onClick={() => setAdding(true)}>Registrar pago</Button>}
          </div>
        }
      />
      {gym.data && can("gyms:update_own") && (
        <div style={{ marginBottom: "var(--space-4)" }}><Card>
          <div className="row between" style={{ alignItems: "center", flexWrap: "wrap", gap: "var(--space-2)" }}>
            <div>
              <strong>Pago online con Stripe</strong>
              <p className="muted" style={{ margin: "2px 0 0 0", fontSize: "0.85rem" }}>
                {gym.data.online_payments_enabled
                  ? "Activo: los socios pueden pagar sus cuotas online desde la app."
                  : "Desactivado: los socios no ven el pago online. Cobras en persona o por transferencia."}
              </p>
            </div>
            <Button
              variant={gym.data.online_payments_enabled ? "secondary" : "primary"}
              disabled={onlineBusy}
              onClick={async () => {
                setOnlineBusy(true); setOnlineError(null);
                try {
                  await http.patch(`/gyms/${gymId}/online-payments`, { enabled: !gym.data?.online_payments_enabled });
                  gym.reload();
                } catch (e) { setOnlineError((e as Error).message); }
                finally { setOnlineBusy(false); }
              }}
            >
              {gym.data.online_payments_enabled ? "Desactivar pago online" : "Activar pago online"}
            </Button>
          </div>
          {onlineError && <Alert tone="danger">{onlineError}</Alert>}
        </Card></div>
      )}
      {rev.data && <div className="grid kpis">
        <StatCard tone="accent" label="Cobrado" value={money(rev.data.paid_cents)} hint={`${rev.data.payments_count} pagos`} />
        <StatCard label="Devuelto" value={money(rev.data.refunded_cents)} />
        <StatCard tone="info" label="Neto" value={money(rev.data.net_cents)} />
        <StatCard label="Pendiente de cobro" value={money(rev.data.pending_cents)} />
      </div>}

      <div className="row" style={{ gap: "var(--space-2)", marginBottom: "var(--space-4)" }}>
        <Button variant={tab === "payments" ? "primary" : "secondary"} onClick={() => setTab("payments")}>
          Cobros y pagos ({pays.data?.length ?? 0})
        </Button>
        <Button variant={tab === "invoices" ? "primary" : "secondary"} onClick={() => setTab("invoices")}>
          Facturas emitidas ({invoices.data?.length ?? 0})
        </Button>
      </div>

      <Loading error={pays.error ?? invoices.error} loading={pays.loading || invoices.loading} />
      {act.error && <Alert tone="danger">{act.error}</Alert>}

      {tab === "payments" ? (
        <Card flush>
          {pays.data && <Table rows={pays.data} rowKey={(p) => p.id} empty="Aún no hay pagos" columns={[
            { header: "Fecha", cell: (p) => dateTimeFmt(p.created_at) },
            { header: "Socio", cell: (p) => name(p.member_id) },
            { header: "Método", cell: (p) => METHODS[p.method as keyof typeof METHODS] },
            { header: "Estado", cell: (p) => <Badge tone={TONE[p.status as keyof typeof TONE]}>{LABEL[p.status as keyof typeof LABEL]}</Badge> },
            { header: "Importe", numeric: true, cell: (p) => <span className="num">{money(p.amount_cents, p.currency)}{p.refunded_cents > 0 && <span className="muted"> (−{money(p.refunded_cents, p.currency)})</span>}</span> },
            { header: "", cell: (p) => {
              const existingInvId = invByPayment.get(p.id);
              return (
                <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap", gap: "var(--space-1)" }}>
                  {p.status === "pending" && can("payments:manage") && (
                    <Button size="sm" onClick={() => doit(() => http.post(`/payments/${p.id}/pay`))}>Cobrar</Button>
                  )}
                  {p.status === "paid" && p.refunded_cents < p.amount_cents && can("payments:manage") && (
                    <Button size="sm" variant="danger" onClick={() => { if (confirm("¿Devolver el importe restante?")) void doit(() => http.post(`/payments/${p.id}/refund`)); }}>Devolver</Button>
                  )}
                  {existingInvId ? (
                    <Button size="sm" variant="secondary" icon="printer" onClick={() => setPreviewInvId(existingInvId)}>
                      Ver factura
                    </Button>
                  ) : (
                    p.status === "paid" && can("payments:manage") && (
                      <Button size="sm" variant="secondary" onClick={() => setInvoicingPay(p)}>Facturar</Button>
                    )
                  )}
                </div>
              );
            } },
          ]} />}
        </Card>
      ) : (
        <Card flush>
          {invoices.data && <Table rows={invoices.data} rowKey={(i) => i.id} empty="No hay facturas emitidas" columns={[
            { header: "Fecha emisión", cell: (i) => dateTimeFmt(i.issued_at) },
            { header: "Nº Factura", cell: (i) => <strong>{i.number}</strong> },
            { header: "Destinatario", cell: (i) => i.customer_name },
            { header: "NIF/CIF", cell: (i) => i.customer_tax_id || "—" },
            { header: "IVA", numeric: true, cell: (i) => `${i.tax_rate_bp / 100}%` },
            { header: "Total", numeric: true, cell: (i) => <span className="num">{money(i.total_cents)}</span> },
            { header: "", cell: (i) => (
              <div className="row" style={{ justifyContent: "flex-end", gap: "var(--space-1)" }}>
                <Button size="sm" variant="secondary" icon="printer" onClick={() => setPreviewInvId(i.id)}>
                  Ver / Imprimir PDF
                </Button>
              </div>
            ) },
          ]} />}
        </Card>
      )}

      {adding && <PaymentForm onDone={reload} onClose={() => setAdding(false)} />}
      {invoicingPay && (
        <InvoiceIssueModal
          payment={invoicingPay}
          onDone={(invId) => {
            setInvoicingPay(null);
            reload();
            setPreviewInvId(invId);
          }}
          onClose={() => setInvoicingPay(null)}
        />
      )}
      {previewInvId && <InvoicePreviewModal invoiceId={previewInvId} onClose={() => setPreviewInvId(null)} />}
    </>
  );
}
