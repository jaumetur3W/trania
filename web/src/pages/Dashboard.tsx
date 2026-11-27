import { useAuth } from "../auth";
import type { MonthPoint, Summary } from "../api";
import { useApi } from "../hooks";
import { Alert, BarChart, Card, LineChart, StatCard, money } from "../ui";
import { Loading, PageHead, dateTimeFmt, monthLabel } from "./common";
import PlatformDashboard from "./PlatformDashboard";

const ACTIONS: Record<string, string> = {
  "member.create": "Alta de socio", "member.update": "Socio modificado", "member.delete": "Baja de socio",
  "membership.create": "Nueva membresía", "membership.renew": "Membresía renovada", "membership.cancel": "Membresía cancelada",
  "payment.create": "Pago registrado", "payment.pay": "Pago cobrado", "payment.refund": "Devolución", "invoice.create": "Factura emitida",
  "booking.create": "Reserva", "booking.cancel": "Reserva cancelada", "attendance.mark": "Asistencia", "schedule.create": "Sesión creada",
  "auth.login": "Inicio de sesión",
};

export default function Dashboard() {
  const { me, gymId } = useAuth();
  const needsGym = me?.role === "SUPERADMIN" && !gymId;
  const s = useApi<Summary>(needsGym ? null : "/dashboard/summary");
  const t = useApi<MonthPoint[]>(needsGym ? null : "/dashboard/trends?months=6");
  // El SUPERADMIN sin gimnasio elegido ve la plataforma entera (visitas, altas, entrenos…), no un panel vacío
  if (needsGym) return <PlatformDashboard />;
  const d = s.data;
  return (
    <>
      <PageHead title="Panel" subtitle="Resumen de actividad del gimnasio" />
      <Loading error={s.error} loading={s.loading} />
      {d && (
        <>
          <div className="stack">
            {d.expiring_memberships_7d > 0 && <Alert tone="warning">{d.expiring_memberships_7d} membresía(s) vencen en los próximos 7 días.</Alert>}
            {d.equipment_out_of_order > 0 && <Alert tone="warning">{d.equipment_out_of_order} equipo(s) fuera de servicio o en mantenimiento.</Alert>}
            {d.pending_payments_cents > 0 && <Alert tone="info">Pagos pendientes de cobro: {money(d.pending_payments_cents)}.</Alert>}
          </div>
          <div className="grid kpis">
            <StatCard icon="users" tone="accent" label="Socios activos" value={d.members_active} hint={`${d.members_total} en total`} />
            <StatCard icon="tag" label="Membresías vigentes" value={d.active_memberships} hint={`${d.expiring_memberships_7d} vencen en 7 días`} />
            <StatCard icon="wallet" tone="info" label="Ingresos del mes" value={money(d.revenue_month_cents)} hint="Neto de devoluciones" />
            <StatCard icon="activity" label="Ocupación ahora" value={d.occupancy_now} hint="Personas dentro" />
            <StatCard icon="plus" label="Altas (30 días)" value={d.new_members_30d} />
            <StatCard icon="logout" label="Bajas (30 días)" value={d.left_members_30d} />
            <StatCard icon="calendar" label="Sesiones (7 días)" value={d.upcoming_sessions_7d} hint={`${d.bookings_upcoming} reservas`} />
          </div>
          <div className="grid two">
            <Card title="Ingresos netos · 6 meses">
              {t.data && <BarChart label="Ingresos netos por mes" data={t.data.map((p) => ({ label: monthLabel(p.month), value: p.revenue_cents }))} format={(n) => money(n)} />}
            </Card>
            <Card title="Altas de socios · 6 meses">
              {t.data && <LineChart label="Altas de socios por mes" data={t.data.map((p) => ({ label: monthLabel(p.month), value: p.new_members }))} />}
            </Card>
          </div>
          <Card title="Actividad reciente">
            {d.recent_activity.length === 0 ? <p className="muted">Aún no hay actividad.</p> : (
              <ul className="activity">
                {d.recent_activity.map((a, i) => <li key={i}><span>{ACTIONS[a.action] ?? a.action}</span><span className="muted">{dateTimeFmt(a.created_at)}</span></li>)}
              </ul>
            )}
          </Card>
        </>
      )}
    </>
  );
}
