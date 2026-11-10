import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Alert, Badge, Card, Empty, Heading, Loading, Muted, ProgressBar, QrCode, StatCard } from "../ui";
import { Screen } from "../ui/Screen";
import { useSession, useUser } from "../session";
import { useLoad } from "../lib/useLoad";
import { currentMembership, daysLeft, elapsedDays, totalDays } from "../lib/membership";
import { dateFmt, dateTimeFmt } from "../lib/format";
import { CATEGORY } from "../lib/labels";
import { space } from "../theme/tokens";
import { RecoveryCard, RecoveryModal } from "./RecoveryModal";

export function HomeScreen() {
  const { api } = useSession();
  const user = useUser();
  const ms = useLoad(() => api.memberships(), [api]);
  const plans = useLoad(() => api.plans(), [api]);
  const bookings = useLoad(() => api.bookings(), [api]);
  const schedules = useLoad(() => api.schedules(), [api]);
  const classes = useLoad(() => api.classes(), [api]);
  const qr = useLoad(() => api.qr(), [api]);
  const recovery = useLoad(() => api.dailyCheckin(), [api]);
  const [showRecoveryModal, setShowRecoveryModal] = useState(false);

  const cur = ms.data ? currentMembership(ms.data) : null;
  const planName = cur ? plans.data?.find((p) => p.id === cur.plan_id)?.name ?? "Suscripción" : null;
  const active = (bookings.data ?? []).filter((b) => b.status === "booked" || b.status === "waitlist");
  const rows = active.map((b) => {
    const s = schedules.data?.find((x) => x.id === b.schedule_id);
    return { b, s, name: classes.data?.find((c) => c.id === s?.class_id)?.name ?? "Clase" };
  }).sort((x, y) => (x.s?.starts_at ?? "").localeCompare(y.s?.starts_at ?? ""));
  const refresh = () => { void Promise.all([ms, plans, bookings, schedules, classes, qr, recovery].map((l) => l.reload())); };
  const err = ms.error ?? bookings.error;

  return (
    <Screen title={`Hola, ${user.first_name}`} subtitle="Tu resumen de hoy" onRefresh={refresh} refreshing={ms.loading && !!ms.data}>
      {err ? <Alert tone="danger">{err}</Alert> : null}
      {ms.loading && !ms.data ? <Loading /> : cur ? (
        <>
          <View style={s.row}>
            <StatCard tone="accent" icon="award" label="Membresía" value={planName ?? ""} hint={`${CATEGORY[cur.category] ?? cur.category} · hasta el ${dateFmt(cur.end_date)}`} />
            <StatCard tone="info" icon="clock" label="Días restantes" value={daysLeft(cur.end_date)} />
          </View>
          <Card title="Tu periodo">
            <ProgressBar tone="info" label="Periodo de membresía consumido" value={elapsedDays(cur)} max={totalDays(cur)} />
            <Muted>{elapsedDays(cur)} de {totalDays(cur)} días consumidos</Muted>
          </Card>
        </>
      ) : (
        <Card title="Membresía"><Empty icon="credit-card">No tienes ninguna membresía vigente. Contrata una en la pestaña Suscripciones.</Empty></Card>
      )}

      <RecoveryCard
        checkin={recovery.data}
        onOpenModal={() => setShowRecoveryModal(true)}
      />

      <RecoveryModal
        visible={showRecoveryModal}
        initial={recovery.data}
        onClose={() => setShowRecoveryModal(false)}
        onSaved={() => { void recovery.reload(); }}
      />

      <Card title="Tu código de acceso">
        {qr.loading && !qr.data ? <Loading /> : qr.error ? <Alert tone="danger">{qr.error}</Alert> : (
          <>
            <QrCode value={qr.data?.access_code} size={200} label="Código QR de acceso al gimnasio" />
            <Muted style={{ textAlign: "center" }}>Preséntalo en el control de acceso. Mantén el brillo de la pantalla alto.</Muted>
          </>
        )}
      </Card>

      <Card title="Reservas activas">
        {bookings.loading && !bookings.data ? <Loading /> : rows.length === 0 ? <Empty icon="calendar">Aún no tienes reservas. Reserva una clase en la pestaña Clases.</Empty> : (
          <View style={{ gap: space[3] }}>
            {rows.map(({ b, s: sch, name }) => (
              <View key={b.id} style={s.item} accessible accessibilityLabel={`${name}, ${sch ? dateTimeFmt(sch.starts_at) : ""}, ${b.status === "booked" ? "reservada" : "en lista de espera"}`}>
                <View style={{ flex: 1 }}><Heading level={3}>{name}</Heading><Muted>{sch ? dateTimeFmt(sch.starts_at) : "—"}</Muted></View>
                <Badge tone={b.status === "booked" ? "success" : "warning"}>{b.status === "booked" ? "Reservada" : "En espera"}</Badge>
              </View>
            ))}
          </View>
        )}
      </Card>
    </Screen>
  );
}
const s = StyleSheet.create({
  row: { flexDirection: "row", gap: space[3], flexWrap: "wrap" },
  item: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 44 },
});
