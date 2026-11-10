import { Link } from "react-router-dom";
import { http, type Booking, type GymClass, type Member, type Membership, type Plan, type Schedule } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, ChangePassword, PhotoUploader, ProgressBar, QrCode, StatCard } from "../ui";
import { Loading, PageHead, dateFmt, dateTimeFmt, useAction } from "./common";

const daysLeft = (end: string) => Math.max(0, Math.ceil((new Date(`${end}T23:59:59`).getTime() - Date.now()) / 86400000));

const BOOKING_WINDOW_DAYS = 5; // debe coincidir con TRANIA_BOOKING_WINDOW_DAYS del backend

export function MemberHome() {
  const { me } = useAuth();
  const ms = useApi<Membership[]>("/me/memberships");
  const plans = useApi<Plan[]>("/plans");
  const qr = useApi<{ access_code: string }>("/me/qr");
  const bookings = useApi<Booking[]>("/me/bookings");
  const active = ms.data?.find((m) => m.status === "active" || m.status === "cancelling");
  const plan = plans.data?.find((p) => p.id === active?.plan_id);
  return (
    <>
      <PageHead title={`Hola, ${me?.first_name}`} subtitle="Tu resumen en TranIA" />
      <Loading error={ms.error} loading={ms.loading} />
      {ms.data && !active && (
        <Card title="Asistente de configuración de perfil">
          <div className="row between" style={{ alignItems: "center" }}>
            <p className="muted" style={{ margin: 0 }}>
              No tienes una membresía vigente. Completa la configuración de tu cuenta y elige tu tarifa con el asistente paso a paso.
            </p>
            <Button onClick={() => window.dispatchEvent(new CustomEvent("trania:open-user-wizard"))}>
              Abrir asistente guiado
            </Button>
          </div>
        </Card>
      )}
      <div className="grid kpis">
        <StatCard tone="accent" icon="tag" label="Membresía" value={active ? (plan?.name ?? "Vigente") : "—"}
          hint={active ? `Hasta el ${dateFmt(active.end_date)}${active.status === "cancelling" ? " · Baja programada" : ""}` : "Sin membresía"} />
        <StatCard tone="info" icon="clock" label="Días restantes" value={active ? daysLeft(active.end_date) : 0} />
        <StatCard icon="calendar" label="Reservas activas" value={bookings.data?.length ?? 0} />
      </div>
      {active && plan && <Card title="Tu periodo"><ProgressBar label="Periodo de membresía consumido" tone="info" value={plan.duration_days - daysLeft(active.end_date)} max={plan.duration_days} /></Card>}
      <Card title="Cuerpo y recuperación"><p className="muted">Registra tus medidas y cómo te recuperas.</p><Link to="/body">Abrir</Link></Card>
      <Card title="Acceso al gimnasio">
        <div className="row" style={{ alignItems: "flex-start", gap: "var(--space-5)" }}>
          {qr.error ? <p className="muted">{qr.error}</p> : <QrCode value={qr.data?.access_code} size={160} label="Tu código QR de acceso" />}
          <p className="muted" style={{ maxWidth: 260 }}>Muestra este código en recepción. Es personal: no lo compartas.</p>
        </div>
      </Card>
      <Card title="Entrenamiento del día">
        <Alert tone="info">Tu plan de entrenamiento inteligente (TranIA Intelligence) estará disponible en una próxima versión.</Alert>
      </Card>
    </>
  );
}

export function MemberClasses() {
  const sched = useApi<Schedule[]>("/schedules");
  const classes = useApi<GymClass[]>("/classes");
  const mine = useApi<Booking[]>("/me/bookings");
  const act = useAction();
  const cname = (id: string) => classes.data?.find((c) => c.id === id)?.name ?? "Clase";
  const booking = (sid: string) => mine.data?.find((b) => b.schedule_id === sid);
  const reload = () => { sched.reload(); mine.reload(); };
  const limit = Date.now() + BOOKING_WINDOW_DAYS * 86400000;
  const upcoming = sched.data?.filter((s) => new Date(s.starts_at).getTime() <= limit);
  return (
    <>
      <PageHead title="Clases" subtitle={`Reserva tu plaza (hasta ${BOOKING_WINDOW_DAYS} días de antelación)`} />
      <Loading error={sched.error} loading={sched.loading} />
      {act.error && <Alert tone="danger">{act.error}</Alert>}
      {upcoming?.length === 0 && <p className="muted">No hay sesiones programadas.</p>}
      <div className="stack">
        {upcoming?.map((s) => {
          const b = booking(s.id);
          const full = s.booked_count >= s.capacity;
          return (
            <Card key={s.id}>
              <div className="row between"><h3>{cname(s.class_id)}</h3>{b && <Badge tone={b.status === "booked" ? "success" : "warning"}>{b.status === "booked" ? "Reservada" : "En espera"}</Badge>}</div>
              <p className="muted">{dateTimeFmt(s.starts_at)}</p>
              <div style={{ margin: "var(--space-3) 0" }}><ProgressBar label="Ocupación" value={s.booked_count} max={s.capacity} /><span className="muted" style={{ fontSize: ".78rem" }}>{s.booked_count}/{s.capacity} plazas</span></div>
              {b ? <Button variant="secondary" onClick={async () => { if (await act.run(() => http.del(`/bookings/${b.id}`))) reload(); }}>Cancelar reserva</Button>
                : <Button onClick={async () => { if (await act.run(() => http.post(`/schedules/${s.id}/bookings`, {}))) reload(); }}>{full ? "Apuntarme a la lista de espera" : "Reservar"}</Button>}
            </Card>
          );
        })}
      </div>
    </>
  );
}

export function MemberProfile() {
  const { me, refreshMe } = useAuth();
  const m = useApi<Member>("/me/member");
  return (
    <>
      <PageHead title="Perfil" />
      <Loading error={m.error} loading={m.loading} />
      <Card title="Asistente de configuración guiada">
        <div className="row between" style={{ alignItems: "center" }}>
          <div>
            <p className="muted" style={{ margin: 0 }}>
              Configura o actualiza tu membresía, foto de perfil, medidas corporales y objetivos deportivos de forma guiada.
            </p>
          </div>
          <Button onClick={() => window.dispatchEvent(new CustomEvent("trania:open-user-wizard"))}>
            Abrir asistente guiado
          </Button>
        </div>
      </Card>
      <Card title="Foto de perfil"><PhotoUploader path="/me/photo" name={`${me?.first_name} ${me?.last_name}`} hasPhoto={Boolean(me?.has_photo)} onChanged={() => void refreshMe()} /></Card>
      <Card>
        <div className="stack">
          <div><span className="muted">Nombre</span><p>{me?.first_name} {me?.last_name}</p></div>
          <div><span className="muted">Email</span><p>{me?.email}</p></div>
          {m.data && <div><span className="muted">Socio desde</span><p>{dateFmt(m.data.joined_at)}</p></div>}
        </div>
      </Card>
      <Card title="Cambiar contraseña"><ChangePassword /></Card>
      <Card title="Mis datos y privacidad"><p className="muted">La exportación y eliminación de tus datos (RGPD) estará disponible próximamente.</p></Card>
    </>
  );
}
