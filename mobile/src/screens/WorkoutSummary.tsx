import { useRef, useState } from "react";
import { Image, Share, StyleSheet, Text, View } from "react-native";
import * as Sharing from "expo-sharing";
import { captureRef } from "react-native-view-shot";
import { Alert, Badge, Button, Card, Muted, ProgressBar } from "../ui";
import { useBrand } from "../brand";
import { shareMessage, workoutStats } from "../lib/liveWorkout";
import { durationLabel, FEELING, summarize } from "../lib/summary";
import { ExerciseThumb } from "../exercises/ExerciseThumb";
import { MUSCLE_LABEL, label } from "../lib/labels";
import { color, space } from "../theme/tokens";
import { fontFamily } from "../theme/typography";
import type { WorkoutLog } from "../api";

/** Tarjeta 4:5 pensada para redes sociales. Usa los colores, nombre y logo del gimnasio (Brand System). */
export function ShareCard({ log }: { log: WorkoutLog }) {
  const { colors, brandName, logoUrl } = useBrand();
  const stats = workoutStats(log);
  const date = new Date(log.finished_at ?? log.started_at).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
  const cells: { label: string; value: string }[] = [
    { label: "VOLUMEN", value: `${stats.volumeKg.toLocaleString("es-ES")} kg` },
    { label: "SERIES", value: String(stats.workingSets) },
    ...(stats.durationMin != null ? [{ label: "DURACIÓN", value: `${stats.durationMin} min` }] : []),
  ];
  return (
    <View style={[card.root, { backgroundColor: colors.background, borderColor: colors.primary }]} accessibilityLabel={`Tarjeta de ${brandName}`}>
      <View style={card.head}>
        {logoUrl ? <Image source={{ uri: logoUrl }} style={card.logo} resizeMode="contain" accessibilityIgnoresInvertColors /> : null}
        <Text style={[card.brand, { color: colors.primary }]}>{brandName}</Text>
      </View>
      <View style={{ gap: 4 }}>
        <Text style={[card.title, { color: colors.text }]}>{log.session_name}</Text>
        <Text style={[card.date, { color: colors.muted }]}>{date}</Text>
      </View>
      <View style={card.stats}>
        {cells.map((c) => (
          <View key={c.label} style={card.cell}>
            <Text style={[card.value, { color: colors.text }]}>{c.value}</Text>
            <Text style={[card.label, { color: colors.muted }]}>{c.label}</Text>
          </View>
        ))}
      </View>
      {log.new_records.length > 0 ? (
        <View style={[card.prBox, { backgroundColor: colors.surface, borderColor: colors.accent }]}>
          <Text style={[card.prTitle, { color: colors.accent }]}>{`🏆 ${log.new_records.length} ${log.new_records.length === 1 ? "nueva marca" : "nuevas marcas"}`}</Text>
          {log.new_records.slice(0, 3).map((r, i) => <Text key={i} style={[card.prLine, { color: colors.text }]}>{`🏆 ${r}`}</Text>)}
        </View>
      ) : null}
      <View style={[card.footer, { backgroundColor: colors.button }]}>
        <Text style={[card.footerText, { color: colors.buttonText }]}>Entrenamiento completado</Text>
      </View>
    </View>
  );
}

const card = StyleSheet.create({
  root: { width: 320, height: 400, borderWidth: 2, borderRadius: 20, padding: 20, justifyContent: "space-between", alignSelf: "center" },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  logo: { width: 36, height: 36 },
  brand: { fontFamily: fontFamily.heading, fontSize: 20 },
  title: { fontFamily: fontFamily.heading, fontSize: 28 },
  date: { fontFamily: fontFamily.body, fontSize: 13 },
  stats: { flexDirection: "row", justifyContent: "space-between" },
  cell: { alignItems: "flex-start", gap: 2 },
  value: { fontFamily: fontFamily.heading, fontSize: 22 },
  label: { fontFamily: fontFamily.bodyMedium, fontSize: 10, letterSpacing: 1 },
  prBox: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 2 },
  prTitle: { fontFamily: fontFamily.bodyBold, fontSize: 14 },
  prLine: { fontFamily: fontFamily.body, fontSize: 12 },
  footer: { borderRadius: 10, paddingVertical: 8, alignItems: "center" },
  footerText: { fontFamily: fontFamily.bodyBold, fontSize: 13 },
});

export function WorkoutSummaryView({ log, onClose }: { log: WorkoutLog; onClose: () => void }) {
  const { brandName } = useBrand();
  const stats = workoutStats(log);
  const sum = summarize(log);
  const shot = useRef<View>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const share = async () => {
    setBusy(true);
    setError(null);
    try {
      if (shot.current && (await Sharing.isAvailableAsync())) {
        const uri = await captureRef(shot, { format: "png", quality: 1, result: "tmpfile", width: 1080, height: 1350 });
        await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: "Compartir entrenamiento" });
      } else {
        await Share.share({ message: shareMessage(brandName, log.session_name, stats, log.new_records) });
      }
    } catch {
      try {
        await Share.share({ message: shareMessage(brandName, log.session_name, stats, log.new_records) });
      } catch {
        setError("No se pudo abrir el menú de compartir.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: space[4] }}>
      <Card title="¡Sesión completada!">
        <Muted>{log.session_name}</Muted>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2], marginTop: space[2] }}>
          <Badge tone="primary">{`${stats.volumeKg.toLocaleString("es-ES")} kg levantados`}</Badge>
          <Badge tone="info">{`${stats.workingSets} series`}</Badge>
          {stats.durationMin != null ? <Badge tone="neutral">{`${stats.durationMin} min`}</Badge> : null}
          {log.new_records.length > 0 ? <Badge tone="success">{`${log.new_records.length} PR`}</Badge> : null}
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2], marginTop: space[2] }}>
          <Badge tone="neutral">{`${durationLabel(sum.seconds)} · ${sum.reps} repeticiones`}</Badge>
          {log.feeling ? <Badge tone="neutral">{`Te has sentido ${FEELING[log.feeling - 1]?.toLowerCase() ?? ""}`}</Badge> : null}
        </View>
        <View style={{ gap: 4, marginTop: space[3] }}>
          <ProgressBar label="Series completadas" value={sum.completion} max={100} />
          <Muted>{`${sum.completion}% de las series previstas`}</Muted>
        </View>
      </Card>

      {sum.exercises.length > 0 ? (
        <Card title="Ejercicio a ejercicio">
          <View style={{ gap: space[3] }}>
            {sum.exercises.map((e) => (
              <View key={e.id} style={{ flexDirection: "row", gap: space[3], alignItems: "flex-start" }}>
                <ExerciseThumb id={log.exercises.find((x) => x.id === e.id)?.exercise_id} muscle={e.muscle} width={64} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: space[2] }}>
                    <Text style={{ flex: 1, fontFamily: fontFamily.bodyBold, fontSize: 15 }}>{e.name}</Text>
                    <Badge tone={e.complete ? "success" : "warning"}>{`${e.done}/${e.target}`}</Badge>
                  </View>
                  <Muted>{`${label(MUSCLE_LABEL, e.muscle)} · mejor serie ${e.top ? `${e.top.weight_kg} kg × ${e.top.reps}` : "—"} · ${e.volume.toLocaleString("es-ES")} kg`}</Muted>
                  {e.deltaKg !== null && e.deltaKg !== 0 ? (
                    <Text style={{ fontFamily: fontFamily.bodyBold, fontSize: 12, color: e.deltaKg > 0 ? color.success : color.warning }}>
                      {`${e.deltaKg > 0 ? "▲" : "▼"} ${Math.abs(e.deltaKg)} kg respecto a la última vez`}
                    </Text>
                  ) : null}
                </View>
              </View>
            ))}
            {sum.skipped.length > 0 ? <Muted>{`Sin registrar: ${sum.skipped.join(", ")}.`}</Muted> : null}
          </View>
        </Card>
      ) : null}

      {log.new_records.length > 0 ? (
        <Card title="Marcas personales">
          <View style={{ gap: space[2] }}>
            {log.new_records.map((r, i) => <Alert key={i} tone="success">{r}</Alert>)}
          </View>
        </Card>
      ) : null}

      {log.recommendations.length > 0 ? (
        <Card title="Para la próxima sesión">
          <View style={{ gap: space[3] }}>
            {log.recommendations.map((rec) => (
              <View key={rec.id} style={{ gap: 4 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Badge tone="info">{rec.kind}</Badge>
                  {rec.exercise_name ? <Text style={{ fontFamily: fontFamily.bodyBold }}>{rec.exercise_name}</Text> : null}
                </View>
                <Text style={{ fontFamily: fontFamily.body, fontSize: 14 }}>{rec.message}</Text>
                {rec.reasons.length > 0 ? (
                  <View style={{ gap: 2 }}>
                    <Muted>{`¿Por qué? (confianza ${rec.confidence})`}</Muted>
                    {rec.reasons.map((reason, i) => <Muted key={i}>{`• ${reason}`}</Muted>)}
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      <View ref={shot} collapsable={false}>
        <ShareCard log={log} />
      </View>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Button size="lg" icon="share-2" busy={busy} onPress={() => void share()}>
        Compartir tarjeta
      </Button>
      <Button variant="ghost" onPress={onClose}>
        Volver a entrenar
      </Button>
    </View>
  );
}
