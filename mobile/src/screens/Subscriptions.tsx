import { useEffect, useState } from "react";
import { Modal, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { Alert, Badge, Button, Card, Empty, Heading, Loading, Muted, StatCard } from "../ui";
import { Screen } from "../ui/Screen";
import { useSession } from "../session";
import { useAction, useLoad } from "../lib/useLoad";
import { checkoutKind, pollCheckout } from "../lib/checkout";
import { membershipState } from "../lib/membership";
import { dateFmt, money } from "../lib/format";
import { CATEGORY } from "../lib/labels";
import { Text } from "react-native";
import { color, space } from "../theme/tokens";
import { fontFamily } from "../theme/typography";
import type { Checkout, Plan } from "../api";

type Flow = { step: "sim"; checkout: Checkout } | { step: "result"; id: string } | null;

export function SubscriptionsScreen() {
  const { api } = useSession();
  const ms = useLoad(() => api.memberships(), [api]);
  const plans = useLoad(() => api.plans(), [api]);
  const act = useAction();
  const [flow, setFlow] = useState<Flow>(null);

  const current = (ms.data ?? []).filter((m) => { const s = membershipState(m); return s === "active" || s === "upcoming"; });
  const planName = (id: string) => plans.data?.find((p) => p.id === id)?.name ?? "Suscripción";

  const buy = async (plan: Plan) => {
    let c: Checkout | null = null;
    if (!(await act.run(async () => { c = await api.checkout(plan.id); }))) return;
    if (!c) return;
    const created: Checkout = c;
    const kind = checkoutKind(created);
    if (kind === "simulator") setFlow({ step: "sim", checkout: created });
    else if (kind === "external" && created.checkout_url) {
      try { await WebBrowser.openBrowserAsync(created.checkout_url); } catch { /* el usuario puede cerrarlo */ }
      setFlow({ step: "result", id: created.id });
    } else act.run(async () => { throw new Error("No se pudo iniciar el pago. Inténtalo de nuevo más tarde."); });
  };
  const closeFlow = () => { setFlow(null); void ms.reload(); };

  return (
    <Screen title="Suscripciones" subtitle="Contrata o renueva online" onRefresh={() => { void ms.reload(); void plans.reload(); }} refreshing={ms.loading && !!ms.data}>
      {(ms.error ?? plans.error) ? <Alert tone="danger">{ms.error ?? plans.error ?? ""}</Alert> : null}
      {act.error ? <Alert tone="danger">{act.error}</Alert> : null}
      {current.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[3] }}>
          {current.map((m) => (
            <StatCard key={m.id} icon="tag" tone={membershipState(m) === "active" ? "accent" : "info"} label={CATEGORY[m.category] ?? m.category} value={planName(m.plan_id)}
              hint={membershipState(m) === "upcoming" ? `Empieza el ${dateFmt(m.start_date)}` : `Hasta el ${dateFmt(m.end_date)}`} />
          ))}
        </View>
      )}
      <Heading level={2}>Tarifas disponibles</Heading>
      {plans.loading && !plans.data ? <Loading /> : (plans.data ?? []).filter((p) => p.price_cents > 0 && p.is_active).length === 0 ? (
        <Card><Empty icon="tag">No hay tarifas disponibles para contratar online.</Empty></Card>
      ) : (plans.data ?? []).filter((p) => p.price_cents > 0 && p.is_active).map((p) => {
        const has = current.some((m) => m.category === p.category);
        return (
          <Card key={p.id}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[3], alignItems: "flex-start" }}>
              <Heading level={3} style={{ flex: 1 }}>{p.name}</Heading><Badge tone="info">{CATEGORY[p.category] ?? p.category}</Badge>
            </View>
            {p.description ? <Muted>{p.description}</Muted> : null}
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: space[2] }}>
              <Text style={{ color: color.primary, fontFamily: fontFamily.heading, fontSize: 26 }}>{money(p.price_cents, p.currency)}</Text>
              <Muted>/ {p.duration_days} días</Muted>
            </View>
            {has ? <Muted style={{ fontSize: 13 }}>Se añadirá a continuación de tu periodo actual.</Muted> : null}
            <Button busy={act.busy} accessibilityLabel={`${has ? "Renovar" : "Contratar"} ${p.name} online`} onPress={() => void buy(p)}>{has ? "Renovar online" : "Contratar online"}</Button>
          </Card>
        );
      })}

      <Modal visible={flow !== null} animationType="slide" onRequestClose={closeFlow} transparent={false}>
        <View style={{ flex: 1, backgroundColor: color.background, padding: space[4], justifyContent: "center", gap: space[4] }}>
          {flow?.step === "sim" && <SimulatorView checkout={flow.checkout} onDone={(id) => setFlow({ step: "result", id })} onClose={closeFlow} />}
          {flow?.step === "result" && <ResultView id={flow.id} onClose={closeFlow} />}
        </View>
      </Modal>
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

/** Resultado: consulta GET /me/checkout/{id} con reintentos hasta que se confirme. */
function ResultView({ id, onClose }: { id: string; onClose: () => void }) {
  const { api } = useSession();
  const [state, setState] = useState<{ c: Checkout | null; error: string | null; done: boolean }>({ c: null, error: null, done: false });
  useEffect(() => {
    let alive = true;
    pollCheckout(() => api.getCheckout(id))
      .then((c) => { if (alive) setState({ c, error: null, done: true }); })
      .catch((e: unknown) => { if (alive) setState({ c: null, error: e instanceof Error ? e.message : "Error inesperado", done: true }); });
    return () => { alive = false; };
  }, [api, id]);
  const st = state.c?.status;
  return (
    <Card>
      {!state.done ? <><Loading /><Alert tone="info">Confirmando el pago…</Alert></> : null}
      {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
      {st === "completed" ? <Alert tone="success">¡Pago confirmado! Tu suscripción ya está activa.</Alert> : null}
      {state.done && st === "open" ? <Alert tone="info">Seguimos esperando la confirmación del banco. Revisa tus suscripciones en unos minutos.</Alert> : null}
      {st && st !== "completed" && st !== "open" ? <Alert tone="danger">El pago no se ha completado. No se ha activado ninguna suscripción.</Alert> : null}
      <Button onPress={onClose}>Volver a mis suscripciones</Button>
    </Card>
  );
}
