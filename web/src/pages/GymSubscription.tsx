import { useState } from "react";
import { http, type GymSubscriptionDetail, type SaaSCheckoutResult } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Modal, Table } from "../ui";
import { Loading, PageHead, dateFmt, useAction } from "./common";

const TIER_COLORS: Record<string, "neutral" | "primary" | "accent" | "success" | "warning"> = {
  free: "neutral",
  pro: "primary",
  elite: "accent",
};

const STATUS_LABELS: Record<string, { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  active: { label: "Activa", tone: "success" },
  trial: { label: "Periodo de prueba", tone: "warning" },
  past_due: { label: "Pago pendiente", tone: "danger" },
  cancelled: { label: "Cancelada", tone: "neutral" },
};

function PlanProgressBar({ label, current, max }: { label: string; current: number; max: number | null }) {
  const pct = max ? Math.min(100, Math.round((current / max) * 100)) : 0;
  const isHigh = pct >= 90;
  return (
    <div style={{ marginBottom: "var(--space-3)" }}>
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 4, fontSize: ".85rem" }}>
        <span>{label}</span>
        <strong>
          {current} / {max ?? "Ilimitado"} {max ? `(${pct}%)` : ""}
        </strong>
      </div>
      <div
        style={{
          width: "100%",
          height: 8,
          borderRadius: 4,
          background: "var(--color-surface-raised, #e2e8f0)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: max ? `${pct}%` : "15%",
            height: "100%",
            borderRadius: 4,
            background: isHigh
              ? "var(--color-danger, #e53e3e)"
              : "var(--color-secondary, #3182ce)",
            transition: "width .3s ease",
          }}
        />
      </div>
    </div>
  );
}

export default function GymSubscription() {
  const { gymId, refreshMe } = useAuth();
  const sub = useApi<GymSubscriptionDetail>(gymId ? `/gyms/${gymId}/subscription` : null);
  const act = useAction();
  const [checkoutResult, setCheckoutResult] = useState<SaaSCheckoutResult | null>(null);
  const [confirmDowngradeTier, setConfirmDowngradeTier] = useState<string | null>(null);

  if (!gymId) {
    return (
      <div className="stack">
        <PageHead title="Mi suscripción" subtitle="Plan SaaS del gimnasio" />
        <Alert tone="warning">Selecciona un gimnasio para ver y gestionar su suscripción.</Alert>
      </div>
    );
  }

  const data = sub.data;
  const plans = data?.available_plans ?? {};

  const handleStartUpgrade = async (targetTier: "pro" | "elite") => {
    let res = null as SaaSCheckoutResult | null;
    const ok = await act.run(async () => {
      res = await http.post<SaaSCheckoutResult>(
        `/gyms/${gymId}/subscription/checkout`,
        { target_tier: targetTier }
      );
    });
    if (ok && res) {
      if (res.simulated) {
        setCheckoutResult(res);
      } else if (res.checkout_url) {
        window.location.href = res.checkout_url;
      }
    }
  };

  const handleSimulatePayment = async () => {
    if (!checkoutResult) return;
    const ok = await act.run(() =>
      http.post(`/gyms/${gymId}/subscription/checkout/${checkoutResult.id}/simulate`, {})
    );
    if (ok) {
      setCheckoutResult(null);
      await refreshMe();
      sub.reload();
    }
  };

  const handleScheduleDowngrade = async (targetTier: "free" | "pro") => {
    const ok = await act.run(() =>
      http.post(`/gyms/${gymId}/subscription/downgrade`, { target_tier: targetTier })
    );
    if (ok) {
      setConfirmDowngradeTier(null);
      await refreshMe();
      sub.reload();
    }
  };

  return (
    <>
      <PageHead
        title="Mi suscripción SaaS"
        subtitle="Gestiona el plan comercial de TranIA, funcionalidades activas y facturación de tu centro deportivo"
      />
      <Loading loading={sub.loading} error={sub.error} />
      {act.error && <Alert tone="danger">{act.error}</Alert>}

      {data && (
        <div className="stack" style={{ gap: "var(--space-4)" }}>
          {data.plan_cancel_at_period_end && (
            <Alert tone="warning">
              <strong>Cancelación programada:</strong> Tu suscripción cambiará al plan{" "}
              <strong>{(data.plan_pending_downgrade ?? "free").toUpperCase()}</strong> el{" "}
              {dateFmt(data.plan_expires_at)}. Conservarás acceso a todas las funciones de tu plan actual
              hasta esa fecha.
            </Alert>
          )}

          {/* Tarjeta de Estado Actual */}
          <div className="grid two" style={{ gap: "var(--space-4)" }}>
            <Card title="Plan actual">
              <div className="stack" style={{ gap: "var(--space-3)" }}>
                <div className="row" style={{ alignItems: "center", justifyContent: "space-between" }}>
                  <div className="row" style={{ alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: "1.4rem", fontWeight: 700 }}>{data.plan_name}</span>
                    <Badge tone={TIER_COLORS[data.plan_tier] ?? "neutral"}>
                      {data.plan_tier.toUpperCase()}
                    </Badge>
                  </div>
                  <Badge tone={STATUS_LABELS[data.plan_status]?.tone ?? "neutral"}>
                    {STATUS_LABELS[data.plan_status]?.label ?? data.plan_status}
                  </Badge>
                </div>

                <div style={{ fontSize: "1.8rem", fontWeight: 800, margin: "4px 0" }}>
                  {data.price_cents > 0 ? `${(data.price_cents / 100).toFixed(0)} €` : "0 €"}
                  <span style={{ fontSize: ".9rem", fontWeight: 400, color: "var(--color-text-muted)" }}>
                    {" "}
                    / {data.billing_period === "month" ? "mes" : data.billing_period}
                  </span>
                </div>

                <p className="muted" style={{ margin: 0 }}>
                  {data.description}
                </p>

                <div
                  style={{
                    background: "var(--color-surface-raised, #f8fafc)",
                    padding: "var(--space-3)",
                    borderRadius: "var(--radius-md)",
                    fontSize: ".85rem",
                  }}
                >
                  <div>
                    <strong>Fecha de inicio:</strong> {dateFmt(data.plan_started_at)}
                  </div>
                  {data.plan_expires_at && (
                    <div style={{ marginTop: 4 }}>
                      <strong>Próxima renovación / fin:</strong> {dateFmt(data.plan_expires_at)}
                    </div>
                  )}
                </div>
              </div>
            </Card>

            <Card title="Capacidad y recursos consumidos">
              <div className="stack" style={{ gap: "var(--space-3)" }}>
                <PlanProgressBar
                  label="Socios activos"
                  current={data.active_members}
                  max={data.max_members}
                />
                <PlanProgressBar
                  label="Entrenadores en plantilla"
                  current={data.active_trainers}
                  max={data.max_trainers}
                />

                <div style={{ marginTop: "var(--space-2)" }}>
                  <strong style={{ fontSize: ".85rem", display: "block", marginBottom: 6 }}>
                    Módulos y características incluidas:
                  </strong>
                  <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
                    {data.features.map((feat) => (
                      <span
                        key={feat}
                        style={{
                          fontSize: ".78rem",
                          padding: "2px 8px",
                          borderRadius: 12,
                          background: "color-mix(in srgb, var(--color-secondary) 15%, transparent)",
                          color: "var(--color-secondary)",
                          fontWeight: 500,
                        }}
                      >
                        ✓ {feat}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </Card>
          </div>

          {/* Comparativa y Cambio de Planes */}
          <Card title="Planes comerciales TranIA">
            <div className="grid three" style={{ gap: "var(--space-4)", alignItems: "stretch" }}>
              {/* PLAN FREE */}
              <div
                style={{
                  border: data.plan_tier === "free" ? "2px solid var(--color-primary)" : "1px solid var(--border)",
                  borderRadius: "var(--radius-lg)",
                  padding: "var(--space-4)",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  background: data.plan_tier === "free" ? "var(--color-surface-raised)" : undefined,
                }}
              >
                <div>
                  <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                    <h3>{plans.free?.name ?? "TranIA FREE"}</h3>
                    {data.plan_tier === "free" && <Badge tone="neutral">Actual</Badge>}
                  </div>
                  <div style={{ fontSize: "1.6rem", fontWeight: 800, margin: "12px 0 6px" }}>0 € / mes</div>
                  <p className="muted" style={{ fontSize: ".85rem", minHeight: 40 }}>
                    {plans.free?.description ?? "Gestión básica para gimnasios iniciándose en TranIA."}
                  </p>
                  <ul style={{ fontSize: ".85rem", paddingLeft: 18, marginTop: 12, lineHeight: 1.6 }}>
                    <li>Hasta 50 socios activos</li>
                    <li>Hasta 2 entrenadores</li>
                    <li>Gestión de acceso y clases</li>
                    <li style={{ textDecoration: "line-through", color: "var(--color-text-muted)" }}>
                      Inteligencia deportiva, autorregulación y explicabilidad (No incluido)
                    </li>
                    <li style={{ textDecoration: "line-through", color: "var(--color-text-muted)" }}>
                      Módulo Wellness y recuperación
                    </li>
                    <li style={{ textDecoration: "line-through", color: "var(--color-text-muted)" }}>
                      Personalización White Label
                    </li>
                  </ul>
                </div>
                <div style={{ marginTop: "var(--space-4)" }}>
                  {data.plan_tier === "free" ? (
                    <Button variant="ghost" disabled style={{ width: "100%" }}>
                      Plan activo
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      style={{ width: "100%" }}
                      onClick={() => setConfirmDowngradeTier("free")}
                    >
                      Bajar a Free
                    </Button>
                  )}
                </div>
              </div>

              {/* PLAN PRO */}
              <div
                style={{
                  border: data.plan_tier === "pro" ? "2px solid var(--color-secondary)" : "1px solid var(--border)",
                  borderRadius: "var(--radius-lg)",
                  padding: "var(--space-4)",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  background: data.plan_tier === "pro" ? "var(--color-surface-raised)" : undefined,
                }}
              >
                <div>
                  <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                    <h3>{plans.pro?.name ?? "TranIA PRO"}</h3>
                    {data.plan_tier === "pro" && <Badge tone="primary">Actual</Badge>}
                  </div>
                  <div style={{ fontSize: "1.6rem", fontWeight: 800, margin: "12px 0 6px", color: "var(--color-secondary)" }}>
                    49 € / mes
                  </div>
                  <p className="muted" style={{ fontSize: ".85rem", minHeight: 40 }}>
                    {plans.pro?.description ?? "Inteligencia deportiva determinista, salud y gestión integral para centros en crecimiento."}
                  </p>
                  <ul style={{ fontSize: ".85rem", paddingLeft: 18, marginTop: 12, lineHeight: 1.6 }}>
                    <li>Hasta 250 socios activos</li>
                    <li>Hasta 10 entrenadores</li>
                    <li>
                      <strong>Explicabilidad y autorregulación algorítmica</strong> (readiness score diario y motivo de cada decisión)
                    </li>
                    <li>
                      <strong>Módulo Wellness</strong> (recuperación, fatiga y adaptación)
                    </li>
                    <li>Motores deportivos deterministas (1RM Epley, periodización)</li>
                    <li style={{ textDecoration: "line-through", color: "var(--color-text-muted)" }}>
                      Marca blanca / White Label
                    </li>
                  </ul>
                </div>
                <div style={{ marginTop: "var(--space-4)" }}>
                  {data.plan_tier === "pro" ? (
                    <Button variant="ghost" disabled style={{ width: "100%" }}>
                      Plan activo
                    </Button>
                  ) : data.plan_tier === "free" ? (
                    <Button
                      variant="primary"
                      style={{ width: "100%" }}
                      onClick={() => handleStartUpgrade("pro")}
                      disabled={act.busy}
                    >
                      Mejorar a PRO
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      style={{ width: "100%" }}
                      onClick={() => setConfirmDowngradeTier("pro")}
                    >
                      Bajar a PRO
                    </Button>
                  )}
                </div>
              </div>

              {/* PLAN ELITE */}
              <div
                style={{
                  border: data.plan_tier === "elite" ? "2px solid var(--color-accent)" : "1px solid var(--border)",
                  borderRadius: "var(--radius-lg)",
                  padding: "var(--space-4)",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  background: data.plan_tier === "elite" ? "var(--color-surface-raised)" : undefined,
                }}
              >
                <div>
                  <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                    <h3>{plans.elite?.name ?? "TranIA ELITE"}</h3>
                    {data.plan_tier === "elite" && <Badge tone="accent">Actual</Badge>}
                  </div>
                  <div style={{ fontSize: "1.6rem", fontWeight: 800, margin: "12px 0 6px", color: "var(--color-accent)" }}>
                    99 € / mes
                  </div>
                  <p className="muted" style={{ fontSize: ".85rem", minHeight: 40 }}>
                    {plans.elite?.description ?? "Experiencia White Label completa, capacidad ilimitada y soporte preferente."}
                  </p>
                  <ul style={{ fontSize: ".85rem", paddingLeft: 18, marginTop: 12, lineHeight: 1.6 }}>
                    <li>
                      <strong>Socios ilimitados</strong>
                    </li>
                    <li>
                      <strong>Entrenadores ilimitados</strong>
                    </li>
                    <li>Todo Pro: inteligencia determinista, autorregulación y explicabilidad técnica</li>
                    <li>
                      <strong>Brand System / White Label</strong> (Personalización de colores y logotipo)
                    </li>
                    <li>Analítica avanzada y soporte prioritario</li>
                  </ul>
                </div>
                <div style={{ marginTop: "var(--space-4)" }}>
                  {data.plan_tier === "elite" ? (
                    <Button variant="ghost" disabled style={{ width: "100%" }}>
                      Plan activo
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      style={{ width: "100%" }}
                      onClick={() => handleStartUpgrade("elite")}
                      disabled={act.busy}
                    >
                      Mejorar a ELITE
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </Card>

          {/* Historial de Facturas SaaS */}
          <Card title="Historial de facturas y pagos SaaS" flush>
            {data.invoices && data.invoices.length === 0 ? (
              <p className="muted" style={{ padding: "var(--space-4)" }}>
                No hay facturas emitidas todavía para este gimnasio.
              </p>
            ) : (
              <Table
                rows={data.invoices}
                rowKey={(inv) => inv.id}
                columns={[
                  { header: "Número", cell: (inv) => <code>{inv.number}</code> },
                  { header: "Fecha", cell: (inv) => dateFmt(inv.created_at) },
                  { header: "Plan", cell: (inv) => inv.plan_tier.toUpperCase() },
                  {
                    header: "Periodo",
                    cell: (inv) => `${dateFmt(inv.period_start)} – ${dateFmt(inv.period_end)}`,
                  },
                  {
                    header: "Importe",
                    cell: (inv) => `${(inv.amount_cents / 100).toFixed(2)} ${inv.currency}`,
                  },
                  {
                    header: "Estado",
                    cell: (inv) => (
                      <Badge tone={inv.status === "paid" ? "success" : "warning"}>
                        {inv.status === "paid" ? "Pagada" : inv.status}
                      </Badge>
                    ),
                  },
                  { header: "Método", cell: (inv) => inv.payment_method.toUpperCase() },
                ]}
              />
            )}
          </Card>

          {/* Historial de Cambios de Plan */}
          <Card title="Registro de cambios de plan y auditoría" flush>
            {data.history && data.history.length === 0 ? (
              <p className="muted" style={{ padding: "var(--space-4)" }}>
                No hay registros de cambio de plan previos.
              </p>
            ) : (
              <Table
                rows={data.history}
                rowKey={(h) => h.id}
                columns={[
                  { header: "Fecha", cell: (h) => dateFmt(h.created_at) },
                  {
                    header: "Transición",
                    cell: (h) => (
                      <span>
                        <code>{h.from_tier.toUpperCase()}</code> → <code>{h.to_tier.toUpperCase()}</code>
                      </span>
                    ),
                  },
                  { header: "Motivo", cell: (h) => h.reason },
                  { header: "Notas", cell: (h) => h.notes ?? "—" },
                ]}
              />
            )}
          </Card>
        </div>
      )}

      {/* Modal de simulación de pago / pasarela */}
      {checkoutResult && (
        <Modal
          title="Pasarela de pago de suscripción"
          onClose={() => setCheckoutResult(null)}
        >
          <div className="stack" style={{ gap: "var(--space-3)" }}>
            <Alert tone="info">
              {checkoutResult.simulated
                ? "Entorno de desarrollo activo (simulación de pasarela de pago)."
                : "Pasarela de pago preparada."}
            </Alert>
            <p>
              Estás a punto de activar la suscripción{" "}
              <strong>TranIA {checkoutResult.target_tier.toUpperCase()}</strong> por un importe de{" "}
              <strong>{(checkoutResult.amount_cents / 100).toFixed(2)} {checkoutResult.currency} / mes</strong>.
            </p>
            {checkoutResult.simulated && (
              <div
                style={{
                  background: "var(--color-surface-raised)",
                  padding: "var(--space-3)",
                  borderRadius: "var(--radius-md)",
                  fontSize: ".85rem",
                }}
              >
                <p style={{ margin: 0 }}>
                  En modo desarrollo puedes simular la confirmación del pago instantáneamente para probar
                  el aprovisionamiento de cuotas y desbloqueo de módulos.
                </p>
              </div>
            )}
            <div className="row" style={{ justifyContent: "flex-end", gap: 8, marginTop: "var(--space-3)" }}>
              <Button variant="ghost" onClick={() => setCheckoutResult(null)}>
                Cancelar
              </Button>
              {checkoutResult.simulated ? (
                <Button
                  variant="primary"
                  onClick={handleSimulatePayment}
                  disabled={act.busy}
                >
                  {act.busy ? "Confirmando..." : "Simular pago completado"}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  onClick={() => {
                    window.location.href = checkoutResult.checkout_url;
                  }}
                >
                  Continuar a Stripe
                </Button>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Modal de confirmación de Downgrade */}
      {confirmDowngradeTier && (
        <Modal
          title="Confirmar cambio de plan a la baja"
          onClose={() => setConfirmDowngradeTier(null)}
        >
          <div className="stack" style={{ gap: "var(--space-3)" }}>
            <p>
              Vas a solicitar el cambio de suscripción al plan{" "}
              <strong>TranIA {confirmDowngradeTier.toUpperCase()}</strong>.
            </p>
            <Alert tone="warning">
              <strong>Mantenimiento de acceso:</strong> El cambio no interrumpirá tu servicio actual
              inmediatamente. Se programará para ejecutarse al final del periodo de facturación actual. Tus
              datos históricos de clientes y salud se conservarán intactos.
            </Alert>
            <div className="row" style={{ justifyContent: "flex-end", gap: 8, marginTop: "var(--space-3)" }}>
              <Button variant="ghost" onClick={() => setConfirmDowngradeTier(null)}>
                Volver
              </Button>
              <Button
                variant="danger"
                onClick={() => handleScheduleDowngrade(confirmDowngradeTier as "free" | "pro")}
                disabled={act.busy}
              >
                {act.busy ? "Programando..." : "Confirmar cambio al fin de periodo"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
