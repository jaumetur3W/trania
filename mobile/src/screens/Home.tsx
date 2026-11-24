import { useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import {
  Alert,
  Badge,
  Button,
  Card,
  Empty,
  Heading,
  Icon,
  Loading,
  Muted,
  ProgressBar,
  QrCode,
  StatCard,
  type IconName,
} from "../ui";
import { Screen } from "../ui/Screen";
import { useSession, useUser } from "../session";
import { useAction, useLoad } from "../lib/useLoad";
import { currentMembership, daysLeft, elapsedDays, totalDays } from "../lib/membership";
import { dateFmt, dateTimeFmt } from "../lib/format";
import { CATEGORY } from "../lib/labels";
import { useBrand } from "../brand";
import { color, radius, space } from "../theme/tokens";
import { fontFamily } from "../theme/typography";
import { RecoveryCard, RecoveryModal } from "./RecoveryModal";
import { SessionCard } from "./Train";
import { pickNextSession } from "../lib/nextSession";

interface QuickAction {
  label: string;
  icon: IconName;
  target: string;
  badge?: string;
}

export function HomeScreen() {
  const { api, state } = useSession();
  const user = state.status === "in" ? state.user : null;
  const nav = useNavigation<any>();
  const { colors } = useBrand();

  // Quien entrena por su cuenta no tiene gimnasio: sin membresía, QR de acceso ni clases.
  // Nada se pide hasta conocer al usuario (evita peticiones de gimnasio en el primer render).
  const personal = user?.account_type === "personal";
  const ms = useLoad(() => (!user || personal ? Promise.resolve([]) : api.memberships()), [api, personal, user?.id]);
  const plans = useLoad(() => (!user || personal ? Promise.resolve([]) : api.plans()), [api, personal, user?.id]);
  const bookings = useLoad(() => (!user || personal ? Promise.resolve([]) : api.bookings()), [api, personal, user?.id]);
  const schedules = useLoad(() => (!user || personal ? Promise.resolve([]) : api.schedules()), [api, personal, user?.id]);
  const classes = useLoad(() => (!user || personal ? Promise.resolve([]) : api.classes()), [api, personal, user?.id]);
  const qr = useLoad(() => (!user || personal ? Promise.resolve(null) : api.qr()), [api, personal, user?.id]);
  const recovery = useLoad(() => api.dailyCheckin(), [api]);
  const currentWorkout = useLoad(() => api.currentWorkout(), [api]);
  const workoutPlans = useLoad(() => api.workoutPlans(), [api]);
  const activePlanId = workoutPlans.data?.find((p) => p.status === "active")?.id;
  const activePlanFull = useLoad(async () => (activePlanId ? api.workoutPlan(activePlanId) : null), [api, activePlanId]);
  const history = useLoad(() => api.workoutHistory(60), [api]);
  const startAct = useAction();

  const [showRecoveryModal, setShowRecoveryModal] = useState(false);

  if (!user) {
    return (
      <Screen title="Inicio" subtitle="Cargando sesión…">
        <Loading />
      </Screen>
    );
  }

  const cur = ms.data ? currentMembership(ms.data) : null;
  const planName = cur ? plans.data?.find((p) => p.id === cur.plan_id)?.name ?? "Suscripción" : null;
  const activeBookings = (bookings.data ?? []).filter((b) => b.status === "booked" || b.status === "waitlist");
  const activePlan = workoutPlans.data?.find((p) => p.status === "active");

  const rows = activeBookings
    .map((b) => {
      const s = schedules.data?.find((x) => x.id === b.schedule_id);
      return { b, s, name: classes.data?.find((c) => c.id === s?.class_id)?.name ?? "Clase" };
    })
    .sort((x, y) => (x.s?.starts_at ?? "").localeCompare(y.s?.starts_at ?? ""));

  const refresh = () => {
    void Promise.all([
      ms.reload(),
      plans.reload(),
      bookings.reload(),
      schedules.reload(),
      classes.reload(),
      qr.reload(),
      recovery.reload(),
      currentWorkout.reload(),
      workoutPlans.reload(),
      activePlanFull.reload(),
      history.reload(),
    ]);
  };

  const err = ms.error ?? bookings.error;

  const quickActions: QuickAction[] = [
    { label: "Entrenar", icon: "activity", target: "Entrenar" },
    { label: "Recuperación", icon: "heart", target: "Progreso" },
    { label: "Progreso", icon: "trending-up", target: "Progreso" },
    { label: "Mi perfil", icon: "user", target: "Perfil" },
  ];

  return (
    <Screen
      title={`Hola, ${user.first_name}`}
      subtitle="Tu panel deportivo de hoy"
      onRefresh={refresh}
      refreshing={ms.loading && !!ms.data}
    >
      {err ? <Alert tone="danger">{err}</Alert> : null}

      {/* 1. ACCESOS RÁPIDOS PRINCIPALES */}
      <View style={s.quickGrid}>
        {quickActions.map((qa) => (
          <TouchableOpacity
            key={qa.label}
            style={[s.quickBtn, { borderColor: color.border, backgroundColor: color.surface }]}
            onPress={() => nav.navigate(qa.target)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Acceso rápido a ${qa.label}`}
          >
            <View style={[s.quickIconCircle, { backgroundColor: color["surface-raised"] }]}>
              <Icon name={qa.icon} size={20} tint={colors.primary} />
            </View>
            <Text style={[s.quickLabel, { color: colors.text }]}>{qa.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Button size="lg" icon="play-circle" onPress={() => nav.navigate("Entrenar", { startFree: true })} accessibilityLabel="Iniciar entrenamiento libre">
        Iniciar Entrenamiento Libre
      </Button>

      {/* 2. SESIÓN EN CURSO O PRÓXIMO ENTRENAMIENTO */}
      {currentWorkout.data ? (
        <Card title="Sesión en curso" style={{ borderColor: colors.primary, borderWidth: 1 }}>
          <View style={{ gap: space[2] }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Heading level={3} style={{ flex: 1 }}>{currentWorkout.data.session_name}</Heading>
              <Badge tone="primary">En curso</Badge>
            </View>
            <Muted>Tienes una sesión abierta. Continúa registrando tus series.</Muted>
            <Button size="md" icon="play" onPress={() => nav.navigate("Entrenar")}>
              Continuar entrenamiento
            </Button>
          </View>
        </Card>
      ) : activePlan ? (
        (() => {
          const next = pickNextSession(activePlanFull.data, history.data ?? []);
          if (!next) {
            return activePlanFull.loading || history.loading ? <Loading /> : (
              <Card title="Entrenamiento de hoy">
                <Muted>Tu rutina «{activePlan.name}» está lista. Ábrela en Entrenar para empezar.</Muted>
                <Button size="md" icon="play" onPress={() => nav.navigate("Entrenar")}>Ir al entrenamiento</Button>
              </Card>
            );
          }
          return (
            <View style={{ gap: space[2] }}>
              <Muted>{next.trainedToday ? "Hoy ya has entrenado. Esto es lo que toca después." : activePlan.name}</Muted>
              <SessionCard
                s={next.session}
                title={`${next.trainedToday ? "Tu siguiente sesión" : "Entrenamiento de hoy"} · ${next.session.name}`}
                startLabel={next.trainedToday ? "Empezar la siguiente" : "Comenzar sesión"}
                busy={startAct.busy}
                onStart={() => {
                  void startAct.run(async () => {
                    await api.startWorkout(next.session.id);
                    await currentWorkout.reload();
                    nav.navigate("Entrenar");
                  });
                }}
              />
              {startAct.error ? <Alert tone="danger">{startAct.error}</Alert> : null}
            </View>
          );
        })()
      ) : null}

      {/* 3. ESTADO DE MEMBRESÍA (solo con gimnasio) */}
      {!personal && (<>
      {ms.loading && !ms.data ? (
        <Loading />
      ) : cur ? (
        <>
          <View style={s.row}>
            <StatCard
              tone="accent"
              icon="award"
              label="Membresía"
              value={planName ?? ""}
              hint={`${CATEGORY[cur.category] ?? cur.category} · hasta el ${dateFmt(cur.end_date)}`}
            />
            <StatCard tone="info" icon="clock" label="Días restantes" value={daysLeft(cur.end_date)} />
          </View>
          <Card title="Tu periodo de abono">
            <ProgressBar tone="info" label="Periodo de membresía consumido" value={elapsedDays(cur)} max={totalDays(cur)} />
            <Muted>{elapsedDays(cur)} de {totalDays(cur)} días consumidos</Muted>
          </Card>
        </>
      ) : (
        <Card title="Membresía">
          <Empty icon="credit-card">
            No tienes ninguna membresía vigente. Contrata o renueva en Perfil &gt; Membresía.
          </Empty>
          <Button
            size="md"
            variant="secondary"
            onPress={() => nav.navigate("Perfil")}
            style={{ marginTop: space[2] }}
          >
            Ver tarifas disponibles
          </Button>
        </Card>
      )}

      </>)}

      {/* 4. RECUPERACIÓN & WELLNESS */}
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

      {!personal && (<>
      {/* 5. CÓDIGO QR DE ACCESO AL CENTRO */}
      <Card title="Tu código de acceso">
        {qr.loading && !qr.data ? (
          <Loading />
        ) : qr.error ? (
          <Alert tone="danger">{qr.error}</Alert>
        ) : (
          <>
            <QrCode value={qr.data?.access_code} size={190} label="Código QR de acceso al gimnasio" />
            <Muted style={{ textAlign: "center" }}>
              Preséntalo en el torno o recepción. Pulsa sobre el código para ampliarlo.
            </Muted>
          </>
        )}
      </Card>

      {/* 6. CLASES RESERVADAS ACTIVAS */}
      <Card
        title="Tus clases reservadas"
        action={
          <Button size="sm" variant="ghost" onPress={() => nav.navigate("Entrenar")}>
            Reservar más
          </Button>
        }
      >
        {bookings.loading && !bookings.data ? (
          <Loading />
        ) : rows.length === 0 ? (
          <Empty icon="calendar">
            Aún no tienes reservas activas. Encuentra y reserva clases en la pestaña Entrenar.
          </Empty>
        ) : (
          <View style={{ gap: space[3] }}>
            {rows.map(({ b, s: sch, name }) => (
              <View
                key={b.id}
                style={s.item}
                accessible
                accessibilityLabel={`${name}, ${sch ? dateTimeFmt(sch.starts_at) : ""}, ${b.status === "booked" ? "reservada" : "en lista de espera"}`}
              >
                <View style={{ flex: 1 }}>
                  <Heading level={3}>{name}</Heading>
                  <Muted>{sch ? dateTimeFmt(sch.starts_at) : "—"}</Muted>
                </View>
                <Badge tone={b.status === "booked" ? "success" : "warning"}>
                  {b.status === "booked" ? "Reservada" : "En espera"}
                </Badge>
              </View>
            ))}
          </View>
        )}
      </Card>
      </>)}
    </Screen>
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: space[3],
    flexWrap: "wrap",
  },
  quickGrid: {
    flexDirection: "row",
    gap: space[2],
    justifyContent: "space-between",
  },
  quickBtn: {
    flex: 1,
    minWidth: 68,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: space[3],
    paddingHorizontal: space[1],
    borderRadius: radius.md,
    borderWidth: 1,
    gap: 6,
  },
  quickIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  quickLabel: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 11,
    textAlign: "center",
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: 44,
  },
});
