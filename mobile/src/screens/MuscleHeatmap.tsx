import { useState } from "react";
import { Text, View } from "react-native";
import { Alert, Button, Card, Loading, Muted } from "../ui";
import { useSession } from "../session";
import { useLoad } from "../lib/useLoad";
import { dateFmt } from "../lib/format";
import { color, radius, space } from "../theme/tokens";
import { fontFamily } from "../theme/typography";
import type { VolumeBand } from "../api";

export const BAND: Record<VolumeBand, { label: string; tint: string }> = {
  none: { label: "Sin datos", tint: color.border },
  unplanned: { label: "No planificado", tint: color.secondary },
  low: { label: "Muy por debajo", tint: color.danger },
  below: { label: "Por debajo", tint: color.warning },
  on_target: { label: "En objetivo", tint: color.success },
  above: { label: "Por encima", tint: color.primary },
};

function shiftWeek(iso: string, weeks: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + weeks * 7);
  return d.toISOString().slice(0, 10);
}

/** Mapa de calor semanal: series efectivas reales frente a las planificadas por el mesociclo. */
export function MuscleHeatmap() {
  const { api } = useSession();
  const [week, setWeek] = useState<string | undefined>(undefined);
  const vol = useLoad(() => api.weeklyVolume(week), [api, week]);
  const d = vol.data;

  return (
    <Card title="Mapa de calor muscular">
      {vol.loading && !d ? <Loading /> : null}
      {vol.error ? <Alert tone="danger">{vol.error}</Alert> : null}
      {d ? (
        <View style={{ gap: space[3] }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Button size="sm" variant="ghost" onPress={() => setWeek(shiftWeek(d.week_start, -1))} accessibilityLabel="Semana anterior">‹</Button>
            <Muted>{`${dateFmt(d.week_start)} – ${dateFmt(d.week_end)}`}</Muted>
            <Button size="sm" variant="ghost" onPress={() => setWeek(shiftWeek(d.week_start, 1))} accessibilityLabel="Semana siguiente">›</Button>
          </View>
          <Muted>
            {d.plan_name && d.mesocycle_week
              ? `Semana ${d.mesocycle_week} del mesociclo · real ${d.total_effective_sets} / planificado ${d.total_planned_sets} series`
              : `Sin rutina activa esa semana · ${d.total_effective_sets} series efectivas`}
          </Muted>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
            {d.muscles.map((m) => {
              const b = BAND[m.band];
              return (
                <View
                  key={m.muscle}
                  accessible
                  accessibilityLabel={`${m.label}: ${m.effective_sets} de ${m.planned_sets} series, ${b.label}`}
                  style={{ width: "48%", padding: space[2], borderRadius: radius.md, borderWidth: 1, borderColor: color.border, backgroundColor: color["surface-raised"], borderLeftColor: b.tint, borderLeftWidth: 5 }}
                >
                  <Text style={{ color: color["text-primary"], fontFamily: fontFamily.bodyBold, fontSize: 13 }}>{m.label}</Text>
                  <Text style={{ color: color["text-primary"], fontFamily: fontFamily.heading, fontSize: 18 }}>
                    {m.effective_sets}
                    <Text style={{ color: color["text-secondary"], fontSize: 12 }}>{` / ${m.planned_sets}`}</Text>
                  </Text>
                  <Muted>{b.label}</Muted>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}
    </Card>
  );
}
