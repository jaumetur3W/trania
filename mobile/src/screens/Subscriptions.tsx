import { useState } from "react";
import { Modal, Switch, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { Alert, Badge, Button, Card, Empty, Heading, Loading, Muted, StatCard } from "../ui";
import { Screen } from "../ui/Screen";
import { useSession } from "../session";
import { useAction, useLoad } from "../lib/useLoad";
import { checkoutKind } from "../lib/checkout";
import { membershipState } from "../lib/membership";
import { dateFmt, money } from "../lib/format";
import { CATEGORY } from "../lib/labels";
import { useBrand } from "../brand";
import { color, space } from "../theme/tokens";
import { fontFamily } from "../theme/typography";
import type { Checkout, Plan } from "../api";

type Flow = { step: "sim"; checkout: Checkout } | { step: "result"; id: string } | null;

export function SubscriptionsView() {
  const { api } = useSession();
  const { colors } = useBrand();
  const ms = useLoad(() => api.memberships(), [api]);
  const plans = useLoad(() => api.plans(), [api]);
  const act = useAction();
  const [flow, setFlow] = useState<Flow>(null);
  const [auto, setAuto] = useState<Record<string, boolean>>({});

  const current = (ms.data ?? []).filter((m) => {
    const s = membershipState(m);
    return s === "active" || s === "upcoming";
  });
  const planName = (id: string) => plans.data?.find((p) => p.id === id)?.name ?? "Suscripción";

  const buy = async (plan: Plan) => {
    let c: Checkout | null = null;
    if (!(await act.run(async () => { c = await api.checkout(plan.id, !!auto[plan.id]); }))) return;
    if (!c) return;
    const created: Checkout = c;
    const kind = checkoutKind(created);
    if (kind === "simulator") setFlow({ step: "sim", checkout: created });
    else if (kind === "external" && created.checkout_url) {
      try { await WebBrowser.openBrowserAsync(created.checkout_url); } catch { /* el usuario puede cerrarlo */ }
      setFlow({ step: "result", id: created.id });
    } else {
      act.run(async () => { throw new Error("No se pudo iniciar el pago. Inténtalo de nuevo más tarde."); });
    }
  };
  const closeFlow = () => { setFlow(null); void ms.reload(); };

  return (
    <View style={{ gap: space[4] }}>
      {(ms.error ?? plans.error) ? <Alert tone="danger">{ms.error ?? plans.error ?? ""}</Alert> : null}
      {act.error ? <Alert tone="danger">{act.error}</Alert> : null}
      {current.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[3] }}>
          {current.map((m) => (
            <StatCard
              key={m.id}
              icon="tag"
              tone={membershipState(m) === "active" ? "accent" : "info"}
              label={CATEGORY[m.category] ?? m.category}
              value={planName(m.plan_id)}
              hint={membershipState(m) === "upcoming" ? `Empieza el ${dateFmt(m.start_date)}` : `Hasta el ${dateFmt(m.end_date)}`}
            />
          ))}
        </View>
      )}
      <Heading level={2}>Tarifas y membresías disponibles</Heading>
      {plans.loading && !plans.data ? (
        <Loading />
      ) : (plans.data ?? []).filter((p) => p.price_cents > 0 && p.is_active).length === 0 ? (
        <Card><Empty icon="tag">No hay tarifas disponibles para contratar online.</Empty></Card>
      ) : (
        (plans.data ?? []).filter((p) => p.price_cents > 0 && p.is_active).map((p) => {
          const has = current.some((m) => m.category === p.category);
          return (
            <Card key={p.id}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[3], alignItems: "flex-start" }}>
                <Heading level={3} style={{ flex: 1 }}>{p.name}</Heading>
                <Badge tone="info">{CATEGORY[p.category] ?? p.category}</Badge>
              </View>
              {p.description ? <Muted>{p.description}</Muted> : null}
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: space[2] }}>
                <Text style={{ color: colors.primary, fontFamily: fontFamily.heading, fontSize: 26 }}>
                  {money(p.price_cents, p.currency)}
                </Text>
                <Muted>/ {p.duration_days} días</Muted>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
                <Switch
                  value={!!auto[p.id]}
                  onValueChange={(v) => setAuto({ ...auto, [p.id]: v })}
                  accessibilityLabel={`Renovar ${p.name} automáticamente`}
                />
                <Muted style={{ flex: 1, fontSize: 13 }}>Renovar automáticamente cada {p.duration_days} días (puedes darte de baja cuando quieras)</Muted>
              </View>
              {has ? <Muted style={{ fontSize: 13 }}>Se añadirá a continuación de tu periodo actual.</Muted> : null}
              <Button
                busy={act.busy}
                accessibilityLabel={`${has ? "Renovar" : "Contratar"} ${p.name} online`}
                onPress={() => void buy(p)}
              >
                {has ? "Renovar online" : "Contratar online"}
              </Button>
            </Card>
          );
        })
      )}

      <Modal visible={flow !== null} animationType="slide" onRequestClose={closeFlow} transparent={false}>
        <View style={{ flex: 1, backgroundColor: colors.background, padding: space[4], justifyContent: "center", gap: space[4] }}>
          {flow?.step === "sim" && <SimulatorView checkout={flow.checkout} onDone={(id) => setFlow({ step: "result", id })} onClose={closeFlow} />}
          {flow?.step === "result" && <ResultView id={flow.id} onClose={closeFlow} />}
        </View>
      </Modal>
    </View>
  );
}

export function SubscriptionsScreen() {
  const { api } = useSession();
  const ms = useLoad(() => api.memberships(), [api]);
  const plans = useLoad(() => api.plans(), [api]);
  return (
    <Screen
      title="Suscripciones"
      subtitle="Contrata o renueva online"
      onRefresh={() => { void ms.reload(); void plans.reload(); }}
      refreshing={ms.loading && !!ms.data}
    >
      <SubscriptionsView />
    </Screen>
  );
}

/** Pantalla del SIMULADOR de pagos (solo desarrollo). Con una pasarela real el socio nunca pasa por aquí. */
function SimulatorView({ checkout, onDone, onClose }: { checkout: Checkout; onDone: (id: string) => void; onClose: () => void }) {
  const { api } = useSession();
  const act = useAction();
  const go = async (approve: boolean) => { if (await act.run(() => api.simulateCheckout(checkout.id, approve))) onDone(checkout.id); };
  return (
    <Card>
      <Alert tone="warning">Modo de pruebas. Esto es un simulador: no se realiza ningún cobro real.</Alert>
      <Heading>Pago de {money(checkout.amount_cents, checkout.currency)}</Heading>
      <Muted>Confirma o rechaza el pago simulado.</Muted>
      {act.error ? <Alert tone="danger">{act.error}</Alert> : null}
      <Button size="lg" busy={act.busy} onPress={() => void go(true)}>Simular pago correcto</Button>
      <Button variant="secondary" disabled={act.busy} onPress={() => void go(false)}>Simular pago rechazado</Button>
      <Button variant="ghost" disabled={act.busy} onPress={onClose}>Cancelar</Button>
    </Card>
  );
}

function ResultView({ id, onClose }: { id: string; onClose: () => void }) {
  const { api } = useSession();
  const chk = useLoad(() => api.getCheckout(id), [api, id]);
  const pending = chk.data?.status === "pending";
  return (
    <Card>
      {chk.loading && !chk.data ? (
        <Loading />
      ) : chk.data?.status === "approved" ? (
        <>
          <Badge tone="success">Pago completado</Badge>
          <Heading>¡Todo listo!</Heading>
          <Muted>Tu membresía se ha actualizado correctamente. Ya puedes acceder al gimnasio.</Muted>
          <Button size="lg" onPress={onClose}>Volver a mis suscripciones</Button>
        </>
      ) : chk.data?.status === "rejected" ? (
        <>
          <Badge tone="danger">Pago rechazado</Badge>
          <Heading>No se pudo procesar</Heading>
          <Muted>Tu entidad rechazó la operación o se canceló el proceso. No se ha realizado ningún cargo.</Muted>
          <Button size="lg" variant="secondary" onPress={onClose}>Intentar de nuevo</Button>
        </>
      ) : (
        <>
          <Badge tone="info">Comprobando</Badge>
          <Heading>Procesando pago…</Heading>
          <Muted>Estamos esperando la confirmación de la pasarela. Puede tardar unos segundos.</Muted>
          <Button size="lg" disabled={pending} onPress={onClose}>Aceptar</Button>
        </>
      )}
    </Card>
  );
}
