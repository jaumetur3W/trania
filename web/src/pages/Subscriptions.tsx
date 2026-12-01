import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { http, openInvoicePrint, type Checkout, type InvoiceDetail, type Membership, type Plan } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Skeleton, SkeletonLines, Table, money } from "../ui";
import { Loading, PageHead, dateFmt, dateTimeFmt, packSavings, useAction } from "./common";
import { MyGymsCard } from "./MyGyms";
import { CATEGORY } from "./Plans";

/** Suscripciones del socio: lo que tiene vigente y lo que puede contratar online. */
export function MemberSubscriptions({ embedded = false }: { embedded?: boolean }) {
  const ms = useApi<Membership[]>("/me/memberships");
  const plans = useApi<Plan[]>("/plans");
  const act = useAction();
  const nav = useNavigate();
  const cancel = async (membership: Membership) => {
    if (!window.confirm(`La baja se hará efectiva el ${dateFmt(membership.end_date)}. Mantendrás el acceso hasta entonces. ¿Continuar?`)) return;
    if (await act.run(() => http.post(`/me/memberships/${membership.id}/cancel`))) ms.reload();
  };
  const resume = async (membership: Membership) => {
    if (await act.run(() => http.post(`/me/memberships/${membership.id}/resume`))) ms.reload();
  };
  const [auto, setAuto] = useState<Record<string, boolean>>({});
  const buy = async (plan: Plan) => {
    let url: string | null = null;
    const ok = await act.run(async () => { const c = await http.post<Checkout>("/me/checkout", { plan_id: plan.id, recurring: !!auto[plan.id] }); url = c.checkout_url; });
    if (!ok || !url) return;
    const target = new URL(url, window.location.origin);
    // Pasarela externa (https en otro dominio) -> redirección completa; pantalla propia (simulador) -> navegación interna
    if (target.protocol === "https:" && target.origin !== window.location.origin) window.location.href = target.href;
    else nav(target.pathname + target.search);
  };
  const current = ms.data?.filter((m) => m.status === "active" || m.status === "upcoming" || m.status === "cancelling") ?? [];
  const planName = (id: string) => plans.data?.find((p) => p.id === id)?.name ?? "Suscripción";
  const statusLabel = { active: "Vigente", upcoming: "Próxima", cancelling: "Baja programada" } as const;
  return (
    <>
      {!embedded && <PageHead title="Suscripciones" subtitle="Contrata o renueva online" />}
      {(ms.error ?? plans.error) && <Alert tone="danger">{ms.error ?? plans.error}</Alert>}
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      <MyGymsCard />
      {current.length > 0 && <div className="grid kpis">{current.map((m) => (
        <Card key={m.id}>
          <div className="row between"><h3>{planName(m.plan_id)}</h3><Badge tone={m.status === "active" ? "success" : m.status === "cancelling" ? "warning" : "info"}>{statusLabel[m.status as keyof typeof statusLabel]}</Badge></div>
          <p className="muted">{CATEGORY[m.category]} · {m.status === "upcoming" ? `Empieza el ${dateFmt(m.start_date)}` : `Acceso hasta el ${dateFmt(m.end_date)}`}</p>
          {m.status === "cancelling" && <p className="muted">No se realizará otro cobro automático.</p>}
          {m.status === "cancelling"
            ? <Button size="sm" variant="secondary" disabled={act.busy} onClick={() => resume(m)}>Deshacer baja</Button>
            : <Button size="sm" variant="danger" disabled={act.busy} onClick={() => cancel(m)}>Darse de baja</Button>}
        </Card>
      ))}</div>}
      <h2>Tarifas disponibles</h2>
      <div className="stack">
        {plans.loading && !plans.data ? (
          [0, 1].map((i) => (
            <Card key={i}>
              <div className="row between" style={{ marginBottom: "var(--space-2)" }}>
                <Skeleton width={160} height={20} />
                <Skeleton width={90} height={20} rounded />
              </div>
              <SkeletonLines lines={2} />
            </Card>
          ))
        ) : plans.data?.filter((p) => p.price_cents > 0).map((p) => {
          const has = current.some((m) => m.category === p.category);
          const saving = packSavings(p, plans.data ?? []);
          return (
            <Card key={p.id}>
              <div className="row between"><h3>{p.name}</h3><Badge tone="info">{CATEGORY[p.category]}</Badge></div>
              {p.description && <p className="muted">{p.description}</p>}
              {saving && <p className="pack-saving">Pack de {saving.months} meses · ahorras {money(saving.savings, p.currency)} ({saving.percentage}%) frente a mensualidades</p>}
              <div className="row between" style={{ marginTop: "var(--space-3)" }}>
                <div><span className="num" style={{ fontSize: "1.6rem", color: "var(--color-primary)" }}>{money(p.price_cents, p.currency)}</span> <span className="muted">/ {p.duration_days} días</span></div>
                <Button disabled={act.busy} onClick={() => buy(p)}>{has ? "Pagar siguiente periodo" : "Contratar online"}</Button>
              </div>
              <label className="row" style={{ gap: 8, marginTop: 8 }}>
                <input type="checkbox" checked={!!auto[p.id]} onChange={(e) => setAuto({ ...auto, [p.id]: e.target.checked })} />
                <span>Renovar automáticamente cada {p.duration_days} días (puedes darte de baja cuando quieras)</span>
              </label>
              {has && <p className="muted" style={{ fontSize: ".8rem", marginTop: 8 }}>Se añadirá al terminar tu periodo actual.</p>}
            </Card>
          );
        })}
      </div>
      <MemberInvoicesSection />
    </>
  );
}

function MemberInvoicesSection() {
  const invs = useApi<InvoiceDetail[]>("/me/invoices");
  const [printingId, setPrintingId] = useState<string | null>(null);

  const print = async (id: string) => {
    try {
      setPrintingId(id);
      await openInvoicePrint(id);
    } finally {
      setPrintingId(null);
    }
  };

  if (!invs.data || invs.data.length === 0) return null;

  return (
    <div style={{ marginTop: "var(--space-6)" }}>
      <h2>Tus facturas y recibos oficiales</h2>
      <Card flush>
        <Table
          rows={invs.data}
          rowKey={(i) => i.id}
          columns={[
            { header: "Fecha emisión", cell: (i) => dateTimeFmt(i.issued_at) },
            { header: "Nº Factura", cell: (i) => <strong>{i.number}</strong> },
            { header: "Concepto", cell: (i) => i.concept },
            { header: "Total", numeric: true, cell: (i) => <span className="num">{money(i.total_cents, i.currency)}</span> },
            {
              header: "",
              cell: (i) => (
                <div className="row" style={{ justifyContent: "flex-end" }}>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="printer"
                    disabled={printingId === i.id}
                    onClick={() => print(i.id)}
                  >
                    {printingId === i.id ? "Abriendo..." : "Descargar / PDF"}
                  </Button>
                </div>
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}

/** Pantalla de pago del SIMULADOR (solo desarrollo). Con Stripe el usuario nunca pasa por aquí. */
export function DevCheckout() {
  const { id } = useParams();
  const c = useApi<Checkout>(`/me/checkout/${id}`);
  const nav = useNavigate();
  const act = useAction();
  const go = async (approve: boolean) => { if (await act.run(() => http.post(`/me/checkout/${id}/simulate?approve=${approve}`))) nav(`/checkout/result?checkout=${id}`); };
  return (
    <main className="center">
      <div className="card auth-card">
        <Alert tone="warning"><strong>Modo de pruebas.</strong> Esto es un simulador: no se realiza ningún cobro real.</Alert>
        <Loading error={c.error} loading={c.loading} />
        {c.data && <>
          <h1>Pago de {money(c.data.amount_cents, c.data.currency)}</h1>
          <p className="muted">Confirma o rechaza el pago simulado.</p>
          {act.error && <Alert tone="danger">{act.error}</Alert>}
          <Button size="lg" disabled={act.busy || c.data.status !== "open"} onClick={() => go(true)}>Simular pago correcto</Button>
          <Button variant="secondary" disabled={act.busy || c.data.status !== "open"} onClick={() => go(false)}>Simular pago rechazado</Button>
        </>}
      </div>
    </main>
  );
}

/** Resultado de la compra. Con Stripe puede tardar unos segundos en llegar el webhook: se consulta hasta confirmar. */
export function CheckoutResult() {
  const [params] = useSearchParams();
  const id = params.get("checkout");
  const [tries, setTries] = useState(0);
  const c = useApi<Checkout>(id ? `/me/checkout/${id}?t=${tries}` : null);
  const nav = useNavigate();
  const { refreshMe } = useAuth();
  useEffect(() => { if (c.data?.status === "completed") void refreshMe(); }, [c.data?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const pending = c.data?.status === "open" && !params.get("cancelled");
  useEffect(() => {
    if (!pending || tries >= 10) return;
    const t = setTimeout(() => setTries((n) => n + 1), 1500);
    return () => clearTimeout(t);
  }, [pending, tries]);
  const st = c.data?.status;
  return (
    <main className="center">
      <div className="card auth-card">
        <Loading error={c.error} loading={c.loading && !c.data} />
        {st === "completed" && <Alert tone="success"><strong>¡Pago confirmado!</strong> Tu suscripción ya está activa.</Alert>}
        {pending && <Alert tone="info">{tries >= 10 ? "Seguimos esperando la confirmación del banco. Revisa tus suscripciones en unos minutos." : "Confirmando el pago…"}</Alert>}
        {(st === "failed" || st === "expired" || params.get("cancelled")) && st !== "completed" && <Alert tone="danger">El pago no se ha completado. No se ha activado ninguna suscripción.</Alert>}
        <Button onClick={() => nav(st === "completed" ? "/" : "/subscriptions")}>{st === "completed" ? "Continuar" : "Volver"}</Button>
      </div>
    </main>
  );
}
