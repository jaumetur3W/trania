import { useEffect, useState } from "react";
import { View } from "react-native";
import { Alert, Badge, Button, Card, Muted, ProgressBar } from "../ui";
import { useSession } from "../session";
import { useAction, useLoad } from "../lib/useLoad";
import { space } from "../theme/tokens";
import type { NutritionSummary } from "../api";
import {
  CATEGORIES, CATEGORY_LABELS, getHealthProvider, syncHealth, type HealthCategory, type HealthProvider, type SyncResult,
} from "../lib/health";

export const SYNC_MESSAGES: Record<SyncResult["status"], (r: SyncResult) => string> = {
  ok: (r) => `Sincronizado: ${r.saved} lecturas guardadas${r.skipped ? ` (${r.skipped} descartadas)` : ""}.`,
  unavailable: () => "Este dispositivo no tiene Apple Salud ni Health Connect disponible.",
  no_consent: () => "Activa al menos una categoría para sincronizar.",
  denied: () => "El sistema no concedió el permiso de lectura. Revísalo en los ajustes de salud del móvil.",
  error: (r) => r.message ?? "No se pudo sincronizar. Inténtalo de nuevo.",
};

/** Resumen de dieta del socio: lo importado de MyFitnessPal, Cronometer, etc. frente a su objetivo. */
export function NutritionCard({ data }: { data: NutritionSummary }) {
  if (data.days_logged === 0) {
    return <Card title="Nutrición"><Muted>Aún no hay datos de dieta. Activa «Nutrición» y conecta tu app de dieta con Apple Salud o Health Connect.</Muted></Card>;
  }
  return (
    <Card title="Nutrición · últimos días">
      <Muted>{data.days_logged} días registrados · media {data.avg_calories ?? "—"} kcal · {data.avg_protein_g ?? "—"} g de proteína</Muted>
      {data.calorie_adherence_pct != null && <ProgressBar label={`Calorías vs objetivo (${data.calorie_adherence_pct}%)`} value={Math.min(data.calorie_adherence_pct, 100)} />}
      {data.protein_adherence_pct != null && <ProgressBar label={`Proteína vs objetivo (${data.protein_adherence_pct}%)`} value={Math.min(data.protein_adherence_pct, 100)} />}
      {data.notes.map((n) => <Muted key={n}>• {n}</Muted>)}
      <Muted>{data.disclaimer}</Muted>
    </Card>
  );
}

export function HealthSyncCard({ provider: injected }: { provider?: HealthProvider | null }) {
  const { api } = useSession();
  const provider = injected === undefined ? getHealthProvider() : injected;
  const [available, setAvailable] = useState<boolean | null>(null);
  const consents = useLoad(() => api.healthConsents(), [api]);
  const nutrition = useLoad(() => api.nutrition(14), [api]);
  const toggle = useAction();
  const sync = useAction();
  const [result, setResult] = useState<SyncResult | null>(null);

  useEffect(() => { void (provider ? provider.available() : Promise.resolve(false)).then(setAvailable); }, [provider]);

  const granted = new Set((consents.data ?? []).filter((c) => c.granted).map((c) => c.category));
  const run = async () => {
    await sync.run(async () => { setResult(await syncHealth(api, provider)); await nutrition.reload(); });
  };
  const change = async (c: HealthCategory, on: boolean) => {
    const ok = await toggle.run(() => (on ? api.grantHealthConsent(c) : api.revokeHealthConsent(c)));
    if (!ok) return;
    await consents.reload();
    if (on) await run(); else await nutrition.reload();
  };

  return (
    <View style={{ gap: space[4] }}>
      <Card title="Dispositivos y apps de salud">
        <Muted>
          Importa peso, composición corporal, sueño, pasos y dieta desde tus básculas, relojes y apps (MyFitnessPal, Garmin, Withings…)
          a través de {provider?.id === "healthkit" ? "Apple Salud" : "Health Connect"}. Solo lectura: TranIA nunca escribe en tu salud.
        </Muted>
        {available === false && (
          <Alert tone="info">
            Esta función necesita la app instalada en un móvil con Apple Salud o Health Connect (no funciona en Expo Go ni en el navegador).
          </Alert>
        )}
        {CATEGORIES.map((c) => (
          <View key={c} style={{ gap: space[2], paddingVertical: space[2] }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space[3] }}>
              <View style={{ flex: 1 }}>
                <Muted>{CATEGORY_LABELS[c].title}</Muted>
                <Muted>{CATEGORY_LABELS[c].hint}</Muted>
              </View>
              <Badge tone={granted.has(c) ? "success" : "neutral"}>{granted.has(c) ? "Activa" : "Desactivada"}</Badge>
            </View>
            <Button size="sm" variant={granted.has(c) ? "secondary" : "primary"} disabled={available === false || toggle.busy}
              accessibilityLabel={`${granted.has(c) ? "Desactivar" : "Activar"} ${CATEGORY_LABELS[c].title}`}
              onPress={() => void change(c, !granted.has(c))}>
              {granted.has(c) ? "Desactivar y borrar lo importado" : "Activar"}
            </Button>
          </View>
        ))}
        {toggle.error && <Alert tone="danger">{toggle.error}</Alert>}
        <Button icon="refresh-cw" busy={sync.busy} disabled={available === false || granted.size === 0} onPress={() => void run()}>Sincronizar ahora</Button>
        {sync.error && <Alert tone="danger">{sync.error}</Alert>}
        {result && <Alert tone={result.status === "ok" ? "success" : "warning"}>{SYNC_MESSAGES[result.status](result)}</Alert>}
        <Muted>
          Son datos de salud. Los ven tu entrenador y los administradores de tu gimnasio; no se venden, no se usan para publicidad
          ni se comparten con terceros. Puedes desactivar una categoría cuando quieras: se borra lo importado de esa categoría.
          Los valores son orientativos y no sustituyen el consejo de un profesional sanitario.
        </Muted>
      </Card>
      {nutrition.data && <NutritionCard data={nutrition.data} />}
    </View>
  );
}
