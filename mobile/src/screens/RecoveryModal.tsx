import { useState } from "react";
import { View, Text, StyleSheet, ScrollView } from "react-native";
import { Alert, Badge, Button, Chip, Field, Heading, Input, ModalDialog, Muted } from "../ui";
import { useSession, useUser } from "../session";
import { useAction } from "../lib/useLoad";
import { RECOVERY_BAND } from "../lib/labels";
import { color, space } from "../theme/tokens";
import { fontFamily } from "../theme/typography";
import type { AutoregulationAdjustment, CheckinInput, Me, RecoveryCheckin } from "../api";

const QUALITY_LABELS: Record<number, string> = { 1: "1 · Muy mala", 2: "2 · Mala", 3: "3 · Normal", 4: "4 · Buena", 5: "5 · Excelente" };
const SORENESS_LABELS: Record<number, string> = { 1: "1 · Ninguna", 2: "2 · Leves", 3: "3 · Medias", 4: "4 · Fuertes", 5: "5 · Severas" };
const STRESS_LABELS: Record<number, string> = { 1: "1 · Mínimo", 2: "2 · Bajo", 3: "3 · Moderado", 4: "4 · Alto", 5: "5 · Extremo" };
const ENERGY_LABELS: Record<number, string> = { 1: "1 · Agotado", 2: "2 · Bajo", 3: "3 · Normal", 4: "4 · Alto", 5: "5 · Al 100%" };

function RatingRow({
  value,
  labels,
  onChange,
}: {
  value: number;
  labels: Record<number, string>;
  onChange: (v: number) => void;
}) {
  return (
    <View style={st.chipsRow}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Chip
          key={n}
          label={labels[n] ?? String(n)}
          radio
          selected={value === n}
          onPress={() => onChange(n)}
        />
      ))}
    </View>
  );
}

export function RecoveryModal({
  visible,
  onClose,
  onSaved,
  initial,
}: {
  visible: boolean;
  onClose: () => void;
  onSaved: (checkin: RecoveryCheckin) => void;
  initial?: RecoveryCheckin | null;
}) {
  const { api } = useSession();
  const act = useAction();
  const [sleepHours, setSleepHours] = useState(initial ? String(initial.sleep_hours) : "7.5");
  const [sleepQuality, setSleepQuality] = useState(initial ? initial.sleep_quality : 4);
  const [soreness, setSoreness] = useState(initial ? initial.soreness : 2);
  const [stress, setStress] = useState(initial ? initial.stress : 2);
  const [energy, setEnergy] = useState(initial ? initial.energy : 4);
  const [restingHr, setRestingHr] = useState(initial?.resting_hr ? String(initial.resting_hr) : "");
  const [localErr, setLocalErr] = useState<string | null>(null);

  const submit = async () => {
    const hours = Number(sleepHours.replace(",", "."));
    if (Number.isNaN(hours) || hours < 0 || hours > 24) {
      setLocalErr("Las horas de sueño deben estar entre 0 y 24.");
      return;
    }
    const hr = restingHr.trim() ? Number(restingHr) : undefined;
    if (hr !== undefined && (Number.isNaN(hr) || hr < 30 || hr > 220)) {
      setLocalErr("El pulso en reposo debe estar entre 30 y 220 ppm.");
      return;
    }
    setLocalErr(null);

    const body: CheckinInput = {
      sleep_hours: hours,
      sleep_quality: sleepQuality,
      soreness,
      stress,
      energy,
      resting_hr: hr,
    };

    let result: RecoveryCheckin | null = null;
    const ok = await act.run(async () => {
      result = await api.saveDailyCheckin(body);
    });

    if (ok && result) {
      onSaved(result);
      onClose();
    }
  };

  return (
    <ModalDialog visible={visible} title="Cuestionario de recuperación" onClose={onClose}>
      <ScrollView contentContainerStyle={st.content} showsVerticalScrollIndicator={false}>
        <Muted>Evalúa tu estado para que el sistema de autorregulación ajuste las cargas del día.</Muted>

        <Input
          label="Horas de sueño"
          value={sleepHours}
          keyboardType="decimal-pad"
          onChangeText={setSleepHours}
          hint="Ejemplo: 7.5"
        />

        <Field label="Calidad del descanso">
          <RatingRow value={sleepQuality} labels={QUALITY_LABELS} onChange={setSleepQuality} />
        </Field>

        <Field label="Dolor muscular / Agujetas">
          <RatingRow value={soreness} labels={SORENESS_LABELS} onChange={setSoreness} />
        </Field>

        <Field label="Nivel de estrés mental">
          <RatingRow value={stress} labels={STRESS_LABELS} onChange={setStress} />
        </Field>

        <Field label="Nivel de energía">
          <RatingRow value={energy} labels={ENERGY_LABELS} onChange={setEnergy} />
        </Field>

        <Input
          label="Pulso en reposo (ppm, opcional)"
          value={restingHr}
          keyboardType="number-pad"
          onChangeText={setRestingHr}
          hint="Si lo mides al despertar"
        />

        {(localErr ?? act.error) ? <Alert tone="danger">{localErr ?? act.error ?? ""}</Alert> : null}

        <View style={st.actions}>
          <Button size="lg" busy={act.busy} onPress={() => void submit()}>
            Guardar cuestionario
          </Button>
          <Button variant="ghost" onPress={onClose}>
            Cancelar
          </Button>
        </View>
      </ScrollView>
    </ModalDialog>
  );
}

export function RecoveryCard({
  checkin,
  onOpenModal,
}: {
  checkin: RecoveryCheckin | null;
  onOpenModal: () => void;
}) {
  let user: Me | null = null;
  try {
    user = useUser();
  } catch {
    // Fuera de sesión
  }

  const isGated =
    user?.gym_plan_tier === "free" ||
    (user?.gym_plan_features && !user.gym_plan_features.includes("wellness"));

  if (isGated) {
    return (
      <View style={st.cardContainer}>
        <View style={st.cardInner}>
          <View style={st.rowBetween}>
            <View style={{ flex: 1 }}>
              <Heading level={2}>Recuperación diaria (Wellness)</Heading>
              <Muted>
                Módulo exclusivo para gimnasios con plan PRO o ELITE. Tus datos históricos se conservan intactos.
              </Muted>
            </View>
            <Badge tone="neutral">Plan PRO</Badge>
          </View>
        </View>
      </View>
    );
  }

  const band = checkin?.band ? RECOVERY_BAND[checkin.band] ?? { label: checkin.band, tone: "info" as const } : null;

  return (
    <View style={st.cardContainer}>
      {checkin ? (
        <View style={st.cardInner}>
          <View style={st.rowBetween}>
            <View style={{ flex: 1 }}>
              <Heading level={2}>Recuperación de hoy</Heading>
              <Muted>{checkin.sleep_hours}h de sueño · {checkin.advice}</Muted>
            </View>
            <Badge tone={band?.tone ?? "info"}>{band?.label ?? `${checkin.score}/100`}</Badge>
          </View>
          <View style={st.scoreRow}>
            <Text style={st.scoreText}>{checkin.score}</Text>
            <Text style={st.scoreMax}>/ 100</Text>
          </View>
          {checkin.factors && checkin.factors.length > 0 ? (
            <View style={{ gap: 2 }}>
              <Muted>Por qué esta puntuación (readiness score):</Muted>
              {checkin.factors.map((f, i) => (
                <Muted key={i}>• {f}</Muted>
              ))}
            </View>
          ) : null}
          <Button variant="secondary" size="sm" icon="check" onPress={onOpenModal}>
            Actualizar cuestionario
          </Button>
        </View>
      ) : (
        <View style={st.cardInner}>
          <View style={st.rowBetween}>
            <View style={{ flex: 1 }}>
              <Heading level={2}>Recuperación diaria</Heading>
              <Muted>Evalúa tu descanso para ajustar el entrenamiento de hoy.</Muted>
            </View>
          </View>
          <Button icon="activity" size="md" onPress={onOpenModal}>
            Completar cuestionario
          </Button>
        </View>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  content: { gap: space[3], paddingBottom: space[2] },
  chipsRow: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  actions: { gap: space[2], marginTop: space[2] },
  cardContainer: { backgroundColor: color.surface, borderRadius: 12, padding: space[4], borderWidth: 1, borderColor: color.border },
  cardInner: { gap: space[3] },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space[2] },
  scoreRow: { flexDirection: "row", alignItems: "baseline", gap: 4 },
  scoreText: { color: color.primary, fontFamily: fontFamily.heading, fontSize: 32 },
  scoreMax: { color: color["text-secondary"], fontFamily: fontFamily.body, fontSize: 16 },
});

/** Ajuste de la sesión de hoy calculado por el motor de autorregulación, con sus motivos. */
export function AutoregulationCard({ adjustment }: { adjustment: AutoregulationAdjustment | null }) {
  if (!adjustment || !adjustment.session) return null;
  const session = adjustment.session;
  const changed = session.exercises.filter((e) => e.target_sets !== e.original_sets || e.rir_offset !== 0);
  return (
    <View style={st.cardContainer}>
      <View style={st.cardInner}>
        <View style={st.rowBetween}>
          <View style={{ flex: 1 }}>
            <Heading level={2}>{`Ajuste de hoy: ${session.name}`}</Heading>
            <Muted>{adjustment.adjustment_summary}</Muted>
          </View>
          <Badge tone="info">{`${adjustment.readiness_score}/100`}</Badge>
        </View>
        <Muted>{adjustment.coach_advice}</Muted>
        {adjustment.readiness_factors.map((f, i) => (
          <Muted key={i}>• {f}</Muted>
        ))}
        {changed.map((e, i) => (
          <Muted key={`ex-${i}`}>
            {e.exercise_name}: {e.original_sets} → {e.target_sets} series
            {e.rir_offset ? ` · RIR ${e.rir_offset > 0 ? "+" : ""}${e.rir_offset}` : ""}
          </Muted>
        ))}
      </View>
    </View>
  );
}
