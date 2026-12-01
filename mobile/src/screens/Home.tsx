import { useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import * as WebBrowser from "expo-web-browser";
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
  Skeleton,
  SkeletonLines,
  StatCard,
  type IconName,
} from "../ui";
import { Screen } from "../ui/Screen";
import { useSession, useUser } from "../session";
import { useLoad } from "../lib/useLoad";
import { pickBadge, pickHomeSession } from "../lib/schedule";
import { WEB_URL } from "../config";
import { currentMembership, daysLeft, elapsedDays, totalDays } from "../lib/membership";
import { dateFmt, dateTimeFmt } from "../lib/format";
import { CATEGORY } from "../lib/labels";
import { useBrand } from "../brand";
import { color, radius, space } from "../theme/tokens";
import { alpha, fontFamily } from "../theme/typography";
import { RecoveryCard, RecoveryModal } from "./RecoveryModal";

interface QuickAction {
  label: string;
  sub: string;
  icon: IconName;
  target: string;
  params?: Record<string, unknown>;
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
  // Sin gimnasio (espacio personal o aún sin unirse a uno: account_type null) tampoco hay QR de acceso.
  const noGym = personal || user?.account_type === null;
  const qr = useLoad(() => (!user || noGym ? Promise.resolve(null) : api.qr()), [api, noGym, user?.id]);
  const recovery = useLoad(() => api.dailyCheckin(), [api]);
  const currentWorkout = useLoad(() => api.currentWorkout(), [api]);
  const workoutPlans = useLoad(() => api.workoutPlans(), [api]);
  // Con rutina activa se carga su detalle y el historial para decidir si toca «hoy» o «siguiente sesión»
  const activePlanId = workoutPlans.data?.find((p) => p.status === "active")?.id;
  const fullPlan = useLoad(() => (activePlanId ? api.workoutPlan(activePlanId) : Promise.resolve(null)), [api, activePlanId]);
  const history = useLoad(() => (activePlanId ? api.workoutHistory(60) : Promise.resolve([])), [api, activePlanId]);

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
  // Si hoy ya ha registrado un entrenamiento: «Tu siguiente sesión»; si no: «Tu entrenamiento de hoy»
  const pick = fullPlan.data ? pickHomeSession(fullPlan.data.sessions, history.data ?? []) : null;
  const openGyms = () => { void WebBrowser.openBrowserAsync(`${WEB_URL}/join`).catch(() => undefined); };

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
      fullPlan.reload(),
      history.reload(),
    ]);
  };

  const err = ms.error ?? bookings.error;

  const quickActions: QuickAction[] = personal
    ? [
        { label: "Mi rutina", sub: "Plan", icon: "activity", target: "Entrenar", params: { tab: "routine" } },
        { label: "Medidas", sub: "Peso", icon: "trending-up", target: "Progreso", params: { tab: "body" } },
        { label: "Recuperación", sub: "Check-in", icon: "heart", target: "Progreso", params: { tab: "recovery" } },
        { label: "Ejercicios", sub: "Catálogo", icon: "database", target: "Entrenar", params: { tab: "catalog" } },
      ]
    : [
        { label: "Clases", sub: "Reservas", icon: "calendar", target: "Entrenar", params: { tab: "classes" } },
        { label: "Medidas", sub: "Peso", icon: "trending-up", target: "Progreso", params: { tab: "body" } },
        { label: "Recuperación", sub: "Check-in", icon: "heart", target: "Progreso", params: { tab: "recovery" } },
        { label: "Ejercicios", sub: "Catálogo", icon: "database", target: "Entrenar", params: { tab: "catalog" } },
      ];

  return (
    <Screen
      title={`Hola, ${user.first_name}`}
      subtitle={
        currentWorkout.data
          ? "Tienes una sesión abierta lista para continuar"
          : pick
            ? (pick.mode === "next" ? "Ya entrenaste hoy · siguiente sesión lista" : "Tu sesión de hoy está lista")
            : "Tu resumen de entrenamiento y progreso"
      }
      onRefresh={refresh}
      refreshing={ms.loading && !!ms.data}
    >
      {err ? <Alert tone="danger">{err}</Alert> : null}

      {/* 1. PRIORIDAD 1: SESIÓN EN CURSO O ENTRENAMIENTO DE HOY */}
      {currentWorkout.data ? (
        <Card variant="hero" title="Sesión en curso">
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
        (Boolean(activePlanId) && !fullPlan.data && !fullPlan.error) || (history.loading && !history.data) ? (
          <View style={{ gap: space[2] }}>
            <Card title={<Skeleton width={175} height={20} />} action={<Skeleton width={76} height={20} />}>
              <View style={{ gap: space[2] }}>
                <Skeleton width={96} height={20} r={999} />
                <Skeleton width="62%" height={20} />
                <Skeleton width="48%" height={14} />
                <Skeleton width="100%" height={48} r={radius.md} />
              </View>
            </Card>
            <Skeleton width="100%" height={48} r={radius.md} />
          </View>
        ) : pick ? (
          <View style={{ gap: space[2] }}>
            <Card
              variant={pick.mode === "today" ? "hero" : "default"}
              title={pick.mode === "today" ? "Tu entrenamiento de hoy" : "Tu siguiente sesión"}
              action={
                <Button size="sm" variant="ghost" onPress={() => nav.navigate("Entrenar", { tab: "routine" })}>
                  Ver rutina
                </Button>
              }
            >
              <View style={{ gap: space[2] }}>
                {pickBadge(pick) ? <View style={{ flexDirection: "row" }}><Badge tone={pick.mode === "today" ? "primary" : "neutral"}>{pickBadge(pick)}</Badge></View> : null}
                <Heading level={3}>{pick.session.name}</Heading>
                <Muted>{pick.session.exercises.length} ejercicios · ~{pick.session.est_minutes} min estimados</Muted>
                {pick.mode === "next" ? (
                  <Muted>{pick.restDay ? "Hoy no tienes sesión programada." : "Hoy ya has entrenado. ¡Buen trabajo!"}</Muted>
                ) : null}
                <Button size="md" icon="play" variant={pick.mode === "today" ? "primary" : "secondary"} onPress={() => nav.navigate("Entrenar", { tab: "routine" })}>
                  Ir al entrenamiento
                </Button>
              </View>
            </Card>
            <Button size="md" variant="secondary" icon="play-circle" onPress={() => nav.navigate("Entrenar", { startFree: true })} accessibilityLabel="Iniciar entrenamiento libre">
              Iniciar Entrenamiento Libre
            </Button>
          </View>
        ) : (
          <View style={{ gap: space[2] }}>
            <Card
              variant="hero"
              title="Tu entrenamiento de hoy"
              action={
                <Button size="sm" variant="ghost" onPress={() => nav.navigate("Entrenar", { tab: "routine" })}>
                  Ver rutina
                </Button>
              }
            >
              <View style={{ gap: space[2] }}>
                <Heading level={3}>{activePlan.name}</Heading>
                <Muted>Generada con TranIA Intelligence. Lista para entrenar.</Muted>
                <Button size="md" icon="play" onPress={() => nav.navigate("Entrenar", { tab: "routine" })}>
                  Ir al entrenamiento
                </Button>
              </View>
            </Card>
            <Button size="md" variant="secondary" icon="play-circle" onPress={() => nav.navigate("Entrenar", { startFree: true })} accessibilityLabel="Iniciar entrenamiento libre">
              Iniciar Entrenamiento Libre
            </Button>
          </View>
        )
      ) : (
        <Card variant="hero" title="Tu entrenamiento de hoy">
          <View style={{ gap: space[3] }}>
            <Muted>Aún no tienes rutina activa. Configura tu plan o empieza una sesión libre ahora.</Muted>
            <View style={{ gap: space[2] }}>
              <Button size="md" icon="play-circle" onPress={() => nav.navigate("Entrenar", { startFree: true })} accessibilityLabel="Iniciar entrenamiento libre">
                Iniciar Entrenamiento Libre
              </Button>
              <Button size="md" variant="secondary" icon="activity" onPress={() => nav.navigate("Entrenar", { tab: "routine" })}>
                Configurar rutina
              </Button>
            </View>
          </View>
        </Card>
      )}

      {/* 2. ACCESOS DIRECTOS ÚNICOS (SIN DUPLICADOS, DIRECTOS AL SUBAPARTADO) */}
      <View style={s.quickGrid}>
        {quickActions.map((qa) => (
          <TouchableOpacity
            key={qa.label}
            style={[s.quickBtn, { borderColor: color.border, backgroundColor: color.surface }]}
            onPress={() => nav.navigate(qa.target, qa.params)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Acceso rápido a ${qa.label}`}
          >
            <View style={[s.quickIconCircle, { backgroundColor: alpha(colors.primary, 0.14) }]}>
              <Icon name={qa.icon} size={18} tint={colors.primary} />
            </View>
            <Text style={[s.quickLabel, { color: colors.text }]} numberOfLines={1}>{qa.label}</Text>
            <Text style={[s.quickSub, { color: colors.muted }]} numberOfLines={1}>{qa.sub}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* 3. ESTADO DE MEMBRESÍA (solo con gimnasio) */}
      {!personal && (<>
      {ms.loading && !ms.data ? (
        <>
          <View style={s.row}>
            <StatCard tone="accent" icon="award" label="Membresía" value="" loading />
            <StatCard tone="info" icon="clock" label="Días restantes" value="" loading />
          </View>
          <Card title="Tu periodo de abono">
            <Skeleton width="100%" height={8} r={radius.pill} />
            <Skeleton width="55%" height={14} />
          </Card>
        </>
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
            onPress={() => nav.navigate("Perfil", { tab: "subscription" })}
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

      {noGym && (
        // Sin gimnasio no hay QR: se le ofrece unirse a uno
        <Card title="Tu código de acceso">
          <Empty icon="map-pin">
            Aún no tienes gimnasio. El código QR de acceso se genera cuando eres socio de un gimnasio; si te unes a uno conservarás todo tu historial.
          </Empty>
          <Button size="md" variant="secondary" icon="map-pin" onPress={openGyms} accessibilityLabel="Ver gimnasios cercanos">
            Ver gimnasios cercanos
          </Button>
        </Card>
      )}

      {!personal && (<>
      {/* 5. CÓDIGO QR DE ACCESO AL CENTRO (solo con gimnasio) */}
      {!noGym && (
      <Card title="Tu código de acceso">
        {qr.loading && !qr.data ? (
          <View style={{ alignItems: "center", gap: space[3] }}>
            <Skeleton width={214} height={214} r={radius.md} />
            <SkeletonLines lines={2} widths={["82%", "64%"]} />
          </View>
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
      )}

      {/* 6. CLASES RESERVADAS ACTIVAS */}
      <Card
        title="Tus clases reservadas"
        action={
          <Button size="sm" variant="ghost" onPress={() => nav.navigate("Entrenar", { tab: "classes" })}>
            Reservar más
          </Button>
        }
      >
        {bookings.loading && !bookings.data ? (
          <SkeletonLines lines={2} widths={["75%", "55%"]} />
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
    borderRadius: radius.lg,
    borderWidth: 1,
    gap: 6,
  },
  quickIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  quickLabel: {
    fontFamily: fontFamily.bodyBold,
    fontSize: 12,
    textAlign: "center",
  },
  quickSub: {
    fontFamily: fontFamily.body,
    fontSize: 10,
    textAlign: "center",
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: 44,
  },
});
