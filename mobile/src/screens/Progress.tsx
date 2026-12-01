import { useEffect, useState } from "react";
import { useNavigation, useRoute } from "@react-navigation/native";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import {
  Alert,
  Badge,
  Button,
  Card,
  Chip,
  Empty,
  Field,
  Heading,
  Icon,
  Input,
  Loading,
  Muted,
  SegmentedNav,
  StatCard,
  type SegmentItem,
} from "../ui";
import { Screen } from "../ui/Screen";
import { useSession } from "../session";
import { useAction, useLoad } from "../lib/useLoad";
import { dateFmt } from "../lib/format";
import { useBrand } from "../brand";
import { color, radius, space } from "../theme/tokens";
import { alpha, fontFamily } from "../theme/typography";
import { AutoregulationCard, RecoveryCard, RecoveryModal } from "./RecoveryModal";
import { MuscleHeatmap } from "./MuscleHeatmap";
import type { ExerciseAnalysis, Measurement, RecordRow } from "../api";

const REC_KIND: Record<string, string> = {
  max_weight: "Peso máximo",
  est_1rm: "1RM estimado",
  max_reps: "Repeticiones máx.",
};

type ProgressTab = "records" | "body" | "recovery";

const TABS: SegmentItem<ProgressTab>[] = [
  { key: "records", label: "Evolución y Marcas", icon: "award" },
  { key: "body", label: "Medidas corporales", icon: "activity" },
  { key: "recovery", label: "Recuperación", icon: "heart" },
];

export function ProgressScreen() {
  const { api } = useSession();
  const { colors } = useBrand();
  const [tab, setTab] = useState<ProgressTab>("records");
  const nav = useNavigation<any>();
  let routeTab: string | undefined;
  try {
    routeTab = useRoute<any>().params?.tab;
  } catch {
    /* fuera de un navegador (tests) */
  }
  useEffect(() => {
    if (routeTab === "records" || routeTab === "body" || routeTab === "recovery") {
      setTab(routeTab);
      try { nav.setParams({ tab: undefined }); } catch { /* sin navegador */ }
    }
  }, [nav, routeTab]);

  // Datos
  const records = useLoad(() => api.records(), [api]);
  const recs = useLoad(() => api.recommendations(), [api]);
  const history = useLoad(() => api.workoutHistory(20), [api]);
  const bodySum = useLoad(() => api.bodySummary(), [api]);
  const measurements = useLoad(() => api.measurements(10), [api]);
  const dailyRecovery = useLoad(() => api.dailyCheckin(), [api]);
  const autoreg = useLoad(() => api.autoregulation().catch(() => null), [api, dailyRecovery.data?.id]);
  const analysisAct = useAction();
  const [analysis, setAnalysis] = useState<ExerciseAnalysis | null>(null);
  const analyze = (exerciseId: string) => {
    void analysisAct.run(async () => { setAnalysis(await api.explainExercise(exerciseId)); });
  };

  // Modales y formularios
  const [showMeasureForm, setShowMeasureForm] = useState(false);
  const [showRecoveryModal, setShowRecoveryModal] = useState(false);
  const [weight, setWeight] = useState("");
  const [fat, setFat] = useState("");
  const [waist, setWaist] = useState("");
  const [hip, setHip] = useState("");
  const [neck, setNeck] = useState("");
  const saveAct = useAction();

  const reloadAll = () => {
    void Promise.all([
      records.reload(),
      recs.reload(),
      history.reload(),
      bodySum.reload(),
      measurements.reload(),
      dailyRecovery.reload(),
    ]);
  };

  const completed = (history.data ?? []).filter((w) => w.status === "completed");

  const saveMeasurement = async () => {
    const num = (v: string) => (v.trim() ? Number(v.replace(",", ".")) : null);
    const w = num(weight), f = num(fat), wa = num(waist), hi = num(hip), ne = num(neck);
    if (w === null && f === null && wa === null) return;
    const ok = await saveAct.run(() =>
      api.saveMeasurement({
        weight_kg: w,
        body_fat_pct: f,
        waist_cm: wa,
        hip_cm: hi,
        neck_cm: ne,
      })
    );
    if (ok) {
      setShowMeasureForm(false);
      setWeight("");
      setFat("");
      setWaist("");
      setHip("");
      setNeck("");
      void bodySum.reload();
      void measurements.reload();
    }
  };

  return (
    <Screen
      title="Progreso"
      subtitle="Tu evolución física y deportiva"
      onRefresh={reloadAll}
      refreshing={records.loading && !!records.data}
    >
      <SegmentedNav items={TABS} activeKey={tab} onChange={setTab} ariaLabel="Secciones de progreso" />

      {/* =================================================================== */}
      {/* 1. EVOLUCIÓN Y MARCAS (RECORDS & RECOMENDACIONES)                   */}
      {/* =================================================================== */}
      {tab === "records" && (
        <View style={{ gap: space[4] }}>
          <View style={s.row}>
            <StatCard
              tone="accent"
              icon="award"
              label="Récords personales"
              value={records.data?.length ?? 0}
              hint="Marcas registradas"
            />
            <StatCard
              tone="info"
              icon="check-circle"
              label="Sesiones completadas"
              value={completed.length}
              hint={`${history.data?.length ?? 0} iniciadas`}
            />
          </View>

          <MuscleHeatmap />

          {recs.data && recs.data.length > 0 && (
            <Card title="Recomendaciones del motor">
              {recs.data.map((r) => (
                <View key={r.id} style={s.recCard}>
                  <View style={s.rowBetween}>
                    <Badge tone="primary">{r.kind}</Badge>
                    {r.exercise_name ? (
                      <Text style={[s.recTitle, { color: colors.text }]}>{r.exercise_name}</Text>
                    ) : null}
                  </View>
                  <Text style={[s.recMessage, { color: colors.text }]}>{r.message}</Text>
                  {r.reasons && r.reasons.length > 0 ? (
                    <View style={{ gap: 2, marginTop: space[1] }}>
                      <Muted>¿Por qué? (confianza {r.confidence})</Muted>
                      {r.reasons.map((reason, i) => (
                        <Muted key={i}>• {reason}</Muted>
                      ))}
                    </View>
                  ) : null}
                </View>
              ))}
            </Card>
          )}

          <Card title="Marcas personales (PRs)">
            {records.loading && !records.data ? (
              <Loading />
            ) : !records.data || records.data.length === 0 ? (
              <Empty icon="award">
                Aún no tienes marcas registradas. Completa tus sesiones para desbloquear récords.
              </Empty>
            ) : (
              <View style={{ gap: space[2] }}>
                {records.data.map((r, i) => (
                  <View
                    key={`${r.exercise_id}-${r.kind}-${i}`}
                    style={s.recordRow}
                    accessible
                    accessibilityLabel={`${r.exercise_name}, ${REC_KIND[r.kind] ?? r.kind}, ${r.value} kg, logrado el ${dateFmt(r.achieved_at)}`}
                  >
                    <View style={[s.recordIcon, { backgroundColor: alpha(colors.primary, 0.14) }]}>
                      <Icon name="award" size={18} tint={colors.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[s.recordName, { color: colors.text }]}>{r.exercise_name}</Text>
                      <Muted>{REC_KIND[r.kind] ?? r.kind} · {dateFmt(r.achieved_at)}</Muted>
                    </View>
                    <View style={[s.recordBadge, { backgroundColor: alpha(colors.primary, 0.12) }]}>
                      <Text style={[s.recordValue, { color: colors.primary }]}>
                        {r.kind === "max_reps" ? `${r.value} reps` : `${r.value} kg`}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </Card>

          <Card title="Análisis de estancamiento (motor de progresión)">
            {records.data && records.data.length > 0 ? (
              <View style={{ gap: space[2] }}>
                <Muted>Elige un ejercicio para ver su tendencia de 1RM (Epley) y los motivos del motor.</Muted>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space[4] }} contentContainerStyle={{ gap: space[2], paddingHorizontal: space[4] }}>
                  {Array.from(new Map(records.data.map((r) => [r.exercise_id, r.exercise_name])).entries()).slice(0, 8).map(([id, name]) => (
                    <Chip key={id} label={`Analizar ${name}`} selected={analysis?.exercise_id === id} onPress={() => analyze(id)} />
                  ))}
                </ScrollView>
                {analysisAct.error ? <Alert tone="danger">{analysisAct.error}</Alert> : null}
                {analysis ? (
                  <View style={{ gap: space[1], marginTop: space[2] }}>
                    <Badge tone={analysis.stalled ? "warning" : "success"}>
                      {analysis.stalled ? "Posible estancamiento" : `Motor ${analysis.engine_version}`}
                    </Badge>
                    <Text style={{ color: colors.text, fontFamily: fontFamily.bodyBold }}>{analysis.exercise_name}</Text>
                    <Text style={{ color: colors.text, fontFamily: fontFamily.body, lineHeight: 21 }}>{analysis.message}</Text>
                    {[...analysis.facts, ...analysis.estimates, ...analysis.reasons].map((line, i) => (
                      <Muted key={i}>• {line}</Muted>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : (
              <Muted>Registra sesiones para poder analizar tu progreso.</Muted>
            )}
          </Card>
        </View>
      )}

      {/* =================================================================== */}
      {/* 2. MEDIDAS CORPORALES & BODY ANALYTICS                              */}
      {/* =================================================================== */}
      {tab === "body" && (
        <View style={{ gap: space[4] }}>
          <View style={s.row}>
            <StatCard
              tone="accent"
              icon="activity"
              label="Peso actual"
              value={bodySum.data?.latest?.weight_kg ? `${bodySum.data.latest.weight_kg} kg` : "—"}
              hint={
                bodySum.data?.weight_change_30d !== null && bodySum.data?.weight_change_30d !== undefined
                  ? `${bodySum.data.weight_change_30d > 0 ? "+" : ""}${bodySum.data.weight_change_30d} kg (30d)`
                  : "Registra tu peso"
              }
            />
            <StatCard
              tone="info"
              icon="pie-chart"
              label="% Graso estimado"
              value={bodySum.data?.est_body_fat_pct ? `${bodySum.data.est_body_fat_pct}%` : "—"}
              hint={bodySum.data?.bmi ? `IMC: ${bodySum.data.bmi.toFixed(1)}` : "Composición corporal"}
            />
          </View>

          {bodySum.data?.goal_feedback ? (
            <Card title="Análisis de tendencia">
              <Text style={{ color: colors.text, fontFamily: fontFamily.body, lineHeight: 21 }}>
                {bodySum.data.goal_feedback}
              </Text>
              {bodySum.data.disclaimer ? (
                <Muted style={{ marginTop: space[2], fontSize: 12 }}>
                  {bodySum.data.disclaimer}
                </Muted>
              ) : null}
            </Card>
          ) : null}

          <Button
            icon={showMeasureForm ? "chevron-up" : "plus"}
            variant={showMeasureForm ? "secondary" : "primary"}
            onPress={() => setShowMeasureForm(!showMeasureForm)}
          >
            {showMeasureForm ? "Ocultar formulario" : "Registrar medidas de hoy"}
          </Button>

          {showMeasureForm && (
            <Card title="Nuevas medidas">
              <View style={{ gap: space[3] }}>
                <View style={s.pair}>
                  <View style={{ flex: 1 }}>
                    <Input label="Peso corporal (kg)" keyboardType="decimal-pad" value={weight} onChangeText={setWeight} placeholder="ej. 75.5" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Input label="% Graso (opcional)" keyboardType="decimal-pad" value={fat} onChangeText={setFat} placeholder="ej. 15.0" />
                  </View>
                </View>
                <View style={s.pair}>
                  <View style={{ flex: 1 }}>
                    <Input label="Cintura (cm, opcional)" keyboardType="decimal-pad" value={waist} onChangeText={setWaist} placeholder="ej. 82.0" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Input label="Cadera (cm, opcional)" keyboardType="decimal-pad" value={hip} onChangeText={setHip} placeholder="ej. 98.0" />
                  </View>
                </View>
                <Input label="Cuello (cm, opcional)" keyboardType="decimal-pad" value={neck} onChangeText={setNeck} placeholder="ej. 38.0" />
                {saveAct.error ? <Alert tone="danger">{saveAct.error}</Alert> : null}
                <Button size="lg" busy={saveAct.busy} onPress={saveMeasurement}>
                  Guardar medidas
                </Button>
              </View>
            </Card>
          )}

          <Card title="Historial reciente de medidas">
            {measurements.loading && !measurements.data ? (
              <Loading />
            ) : !measurements.data || measurements.data.length === 0 ? (
              <Empty icon="activity">No hay registros de medidas guardados todavía.</Empty>
            ) : (
              <View style={{ gap: space[2] }}>
                {measurements.data.map((m) => (
                  <View key={m.id} style={s.measureRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={[s.measureDate, { color: colors.text }]}>{dateFmt(m.measured_on)}</Text>
                      <Muted>
                        {m.waist_cm ? `Cintura: ${m.waist_cm} cm · ` : ""}
                        {m.hip_cm ? `Cadera: ${m.hip_cm} cm · ` : ""}
                        {m.body_fat_pct ? `${m.body_fat_pct}% graso` : ""}
                      </Muted>
                    </View>
                    <Text style={[s.measureWeight, { color: colors.primary }]}>
                      {m.weight_kg ? `${m.weight_kg} kg` : "—"}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </Card>
        </View>
      )}

      {/* =================================================================== */}
      {/* 3. RECUPERACIÓN & WELLNESS                                         */}
      {/* =================================================================== */}
      {tab === "recovery" && (
        <View style={{ gap: space[4] }}>
          <RecoveryCard
            checkin={dailyRecovery.data}
            onOpenModal={() => setShowRecoveryModal(true)}
          />

          <AutoregulationCard adjustment={autoreg.data} />

          <RecoveryModal
            visible={showRecoveryModal}
            initial={dailyRecovery.data}
            onClose={() => setShowRecoveryModal(false)}
            onSaved={() => {
              void dailyRecovery.reload();
            }}
          />

          <Card title="¿Por qué es importante la recuperación?">
            <Text style={{ color: colors.text, fontFamily: fontFamily.body, lineHeight: 22 }}>
              TranIA analiza diariamente tu descanso, estrés y fatiga muscular para modular el volumen y la intensidad del entrenamiento (autoregulación deportiva).
            </Text>
            <View style={{ marginTop: space[3], gap: space[2] }}>
              <View style={s.bulletRow}>
                <Text style={{ color: colors.primary }}>•</Text>
                <Text style={{ color: color["text-secondary"], flex: 1, fontSize: 13 }}>
                  <Text style={{ color: colors.text, fontWeight: "600" }}>Buena recuperación:</Text> Puedes mantener o incrementar las cargas y series propuestas.
                </Text>
              </View>
              <View style={s.bulletRow}>
                <Text style={{ color: colors.primary }}>•</Text>
                <Text style={{ color: color["text-secondary"], flex: 1, fontSize: 13 }}>
                  <Text style={{ color: colors.text, fontWeight: "600" }}>Fatiga o estrés alto:</Text> El motor sugiere reservar repeticiones (RIR más alto) o una sesión de descarga activa.
                </Text>
              </View>
            </View>
          </Card>
        </View>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: space[3],
    flexWrap: "wrap",
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  recCard: {
    padding: space[3],
    borderRadius: radius.md,
    backgroundColor: color["surface-raised"],
    borderWidth: 1,
    borderColor: color.border,
    gap: space[2],
    marginBottom: space[2],
  },
  recTitle: {
    fontFamily: fontFamily.bodyBold,
    fontSize: 14,
  },
  recMessage: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 19,
  },
  recordIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", marginRight: space[3] },
  recordRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: space[2],
    borderBottomWidth: 1,
    borderBottomColor: color.border,
    minHeight: 44,
  },
  recordName: {
    fontFamily: fontFamily.bodyBold,
    fontSize: 15,
  },
  recordBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.md,
    backgroundColor: color["surface-raised"],
  },
  recordValue: {
    fontFamily: fontFamily.heading,
    fontSize: 16,
    fontWeight: "700",
  },
  measureRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: space[2],
    borderBottomWidth: 1,
    borderBottomColor: color.border,
    minHeight: 40,
  },
  measureDate: {
    fontFamily: fontFamily.bodyBold,
    fontSize: 14,
  },
  measureWeight: {
    fontFamily: fontFamily.heading,
    fontSize: 17,
    fontWeight: "700",
  },
  pair: { flexDirection: "row", gap: space[3] },
  bulletRow: {
    flexDirection: "row",
    gap: space[2],
    alignItems: "flex-start",
  },
});
