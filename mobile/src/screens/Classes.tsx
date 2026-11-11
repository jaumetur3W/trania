import { View } from "react-native";
import { Alert, Badge, Button, Card, Empty, Heading, Loading, Muted } from "../ui";
import { Screen } from "../ui/Screen";
import { useSession } from "../session";
import { useAction, useLoad } from "../lib/useLoad";
import { dateTimeFmt, timeFmt } from "../lib/format";
import { space } from "../theme/tokens";

export function ClassesView() {
  const { api } = useSession();
  const schedules = useLoad(() => api.schedules(), [api]);
  const classes = useLoad(() => api.classes(), [api]);
  const bookings = useLoad(() => api.bookings(), [api]);
  const act = useAction();

  const mine = new Map((bookings.data ?? []).filter((b) => b.status !== "cancelled").map((b) => [b.schedule_id, b]));
  const now = Date.now();
  const upcoming = (schedules.data ?? []).filter((s) => s.status === "scheduled" && new Date(s.ends_at).getTime() > now)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const reloadAll = async () => { await Promise.all([schedules.reload(), bookings.reload()]); };
  const doAct = async (fn: () => Promise<unknown>) => { if (await act.run(fn)) await reloadAll(); };
  const loading = (schedules.loading && !schedules.data) || (bookings.loading && !bookings.data);

  return (
    <View style={{ gap: space[3] }}>
      {(schedules.error ?? bookings.error) ? <Alert tone="danger">{schedules.error ?? bookings.error ?? ""}</Alert> : null}
      {act.error ? <Alert tone="danger">{act.error}</Alert> : null}
      {loading ? (
        <Loading />
      ) : upcoming.length === 0 ? (
        <Card><Empty icon="calendar">No hay sesiones de clases programadas próximamente.</Empty></Card>
      ) : (
        upcoming.map((s) => {
          const name = classes.data?.find((c) => c.id === s.class_id)?.name ?? "Clase";
          const b = mine.get(s.id);
          const full = s.booked_count >= s.capacity;
          const status = b ? (b.status === "booked" ? "Reservada" : "En lista de espera") : full ? "Completa" : "Plazas libres";
          return (
            <Card key={s.id}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: space[3] }}>
                <View style={{ flex: 1 }}>
                  <Heading level={3}>{name}</Heading>
                  <Muted>{dateTimeFmt(s.starts_at)} – {timeFmt(s.ends_at)}</Muted>
                </View>
                <Badge tone={b ? (b.status === "booked" ? "success" : "warning") : full ? "danger" : "info"}>{status}</Badge>
              </View>
              <Muted>{s.booked_count}/{s.capacity} plazas{s.waitlist_count > 0 ? ` · ${s.waitlist_count} en espera` : ""}</Muted>
              {b ? (
                <Button
                  variant="danger"
                  busy={act.busy}
                  accessibilityLabel={`${b.status === "booked" ? "Cancelar reserva" : "Salir de la lista de espera"} de ${name}`}
                  onPress={() => void doAct(() => api.cancelBooking(b.id))}
                >
                  {b.status === "booked" ? "Cancelar reserva" : "Salir de la lista de espera"}
                </Button>
              ) : (
                <Button
                  busy={act.busy}
                  accessibilityLabel={`${full ? "Apuntarme en lista de espera" : "Reservar"} ${name}`}
                  onPress={() => void doAct(() => api.book(s.id))}
                >
                  {full ? "Apuntarme en lista de espera" : "Reservar"}
                </Button>
              )}
            </Card>
          );
        })
      )}
    </View>
  );
}

export function ClassesScreen() {
  return (
    <Screen title="Clases" subtitle="Reserva tu plaza">
      <ClassesView />
    </Screen>
  );
}
