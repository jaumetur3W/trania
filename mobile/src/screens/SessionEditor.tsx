import { useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Alert, Badge, Button, Chip, Input, Loading, ModalDialog, Muted } from "../ui";
import { useSession } from "../session";
import { useAction, useLoad } from "../lib/useLoad";
import { MUSCLE_LABEL, ROLE, label } from "../lib/labels";
import { WEEKDAYS } from "../lib/schedule";
import { MAX_EXERCISES, addLine, buildEditBody, linesFrom, moveLine, removeLine, validateLines, type EditLine } from "../lib/planEdit";
import { useBrand } from "../brand";
import { CustomExerciseForm } from "./CustomExerciseForm";
import { space } from "../theme/tokens";
import { fontFamily } from "../theme/typography";
import type { PlanSession, WorkoutPlan } from "../api";

/** Editar una sesión de la rutina (botón del lápiz): día de la semana, ejercicios (añadir, quitar, reordenar), series y repeticiones. */
export function SessionEditorModal({ plan, session, onClose, onSaved }: { plan: WorkoutPlan; session: PlanSession; onClose: () => void; onSaved: () => void }) {
  const { api } = useSession();
  const { colors } = useBrand();
  const [lines, setLines] = useState<EditLine[]>(() => linesFrom(session));
  const [weekday, setWeekday] = useState<number | null>(session.weekday ?? null);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const catalog = useLoad(() => (adding ? api.exercisesCatalog() : Promise.resolve([])), [api, adding]);
  const act = useAction();
  const problem = validateLines(lines);

  const matches = useMemo(() => {
    const n = q.trim().toLowerCase();
    const have = new Set(lines.map((l) => l.exercise_id));
    return (catalog.data ?? [])
      .filter((e) => !have.has(e.id) && (!n || e.name.toLowerCase().includes(n) || label(MUSCLE_LABEL, e.primary_muscle).toLowerCase().includes(n)))
      .slice(0, 8);
  }, [catalog.data, lines, q]);

  const patch = (key: string, p: Partial<EditLine>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));

  const save = async () => {
    if (problem || !session.id) return;
    const changedDay = weekday !== (session.weekday ?? null);
    const ok = await act.run(() => api.editPlanSession(plan.id, session.id as string, buildEditBody(lines, changedDay ? weekday : undefined)));
    if (ok) {
      onSaved();
      onClose();
    }
  };

  return (
    <ModalDialog visible title={`Editar ${session.name}`} onClose={onClose}>
      <ScrollView contentContainerStyle={{ gap: space[3] }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ maxHeight: 520 }}>
        <View style={{ gap: space[1] }} accessibilityLabel="Día de la semana">
          <Muted>Día de la semana (si ya lo tiene otra sesión, se intercambian)</Muted>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[1] }}>
            <Chip label="Sin día" selected={weekday == null} onPress={() => setWeekday(null)} radio />
            {WEEKDAYS.map((d, i) => (
              <Chip key={d} label={d.slice(0, 3)} selected={weekday === i} onPress={() => setWeekday(i)} radio />
            ))}
          </View>
        </View>

        {lines.map((l, i) => (
          <View key={l.key} style={{ gap: space[2] }} accessibilityLabel={`Ejercicio ${l.name}`}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[2], alignItems: "flex-start" }}>
              <Text style={{ flex: 1, color: colors.text, fontFamily: fontFamily.bodyBold, fontSize: 15 }}>{l.name}</Text>
              <View style={{ flexShrink: 0 }}>
                <Badge tone={l.role === "main" ? "primary" : l.role === "secondary" ? "info" : "neutral"}>{l.role ? (ROLE[l.role] ?? l.role) : "Nuevo"}</Badge>
              </View>
            </View>
            <View style={{ flexDirection: "row", gap: space[2], alignItems: "flex-end" }}>
              <View style={{ flex: 1 }}><Input label="Series" accessibilityLabel={`Series de ${l.name}`} keyboardType="number-pad" value={l.sets} onChangeText={(v) => patch(l.key, { sets: v })} /></View>
              <View style={{ flex: 1 }}><Input label="Reps mín." accessibilityLabel={`Repeticiones mínimas de ${l.name}`} keyboardType="number-pad" value={l.reps_min} onChangeText={(v) => patch(l.key, { reps_min: v })} /></View>
              <View style={{ flex: 1 }}><Input label="Reps máx." accessibilityLabel={`Repeticiones máximas de ${l.name}`} keyboardType="number-pad" value={l.reps_max} onChangeText={(v) => patch(l.key, { reps_max: v })} /></View>
            </View>
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: space[1] }}>
              <Button variant="ghost" size="sm" icon="arrow-up" accessibilityLabel={`Subir ${l.name}`} disabled={i === 0} onPress={() => setLines((ls) => moveLine(ls, l.key, -1))} />
              <Button variant="ghost" size="sm" icon="arrow-down" accessibilityLabel={`Bajar ${l.name}`} disabled={i === lines.length - 1} onPress={() => setLines((ls) => moveLine(ls, l.key, 1))} />
              <Button variant="ghost" size="sm" icon="trash-2" accessibilityLabel={`Quitar ${l.name}`} onPress={() => setLines((ls) => removeLine(ls, l.key))} />
            </View>
          </View>
        ))}

        {creating ? (
          <CustomExerciseForm
            initialName={q.trim()}
            onCancel={() => setCreating(false)}
            onCreated={(e) => {
              setLines((ls) => addLine(ls, { id: e.id, name: e.name, reps_min: e.reps_min ?? 8, reps_max: e.reps_max ?? 12 }));
              setQ("");
              setCreating(false);
              setAdding(false);
            }}
          />
        ) : adding ? (
          <View style={{ gap: space[2] }}>
            <Input accessibilityLabel="Buscar ejercicio" placeholder="Nombre o músculo" value={q} onChangeText={setQ} />
            {catalog.loading && !catalog.data ? <Loading /> : null}
            {catalog.error ? <Alert tone="danger">{catalog.error}</Alert> : null}
            {matches.length === 0 && !catalog.loading ? <Muted>Ningún ejercicio coincide.</Muted> : null}
            {matches.map((e) => (
              <Button
                key={e.id}
                variant="secondary"
                size="md"
                onPress={() => {
                  setLines((ls) => addLine(ls, { id: e.id, name: e.name, reps_min: e.reps_min ?? 8, reps_max: e.reps_max ?? 12 }));
                  setQ("");
                  setAdding(false);
                }}
              >
                {`${e.name} · ${label(MUSCLE_LABEL, e.primary_muscle)}${e.is_custom ? " · tuyo" : ""}`}
              </Button>
            ))}
            <Button variant="ghost" size="sm" icon="plus" disabled={lines.length >= MAX_EXERCISES} onPress={() => setCreating(true)}>
              ¿No está? Crear ejercicio propio
            </Button>
          </View>
        ) : (
          <Button variant="secondary" size="md" icon="plus" onPress={() => setAdding(true)}>
            Añadir ejercicio
          </Button>
        )}

        {problem ? <Alert tone="warning">{problem}</Alert> : null}
        {act.error ? <Alert tone="danger">{act.error}</Alert> : null}
        <Button size="md" busy={act.busy} disabled={Boolean(problem)} onPress={() => void save()}>
          Guardar cambios
        </Button>
      </ScrollView>
    </ModalDialog>
  );
}
