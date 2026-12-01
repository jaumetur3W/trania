import { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Alert, Icon, Input, Loading, ModalDialog, Muted } from "../ui";
import { useBrand } from "../brand";
import { useSession } from "../session";
import { useAction, useLoad } from "../lib/useLoad";
import { MUSCLE_LABEL, label } from "../lib/labels";
import { color, radius, space } from "../theme/tokens";
import { alpha, fontFamily } from "../theme/typography";

/** Añade un ejercicio del catálogo a un entrenamiento libre en curso. */
export function AddExerciseModal({ visible, workoutId, onDone, onClose }: { visible: boolean; workoutId: string; onDone: () => void; onClose: () => void }) {
  const { api } = useSession();
  const { colors } = useBrand();
  const catalog = useLoad(() => (visible ? api.exercisesCatalog() : Promise.resolve([])), [api, visible]);
  const [q, setQ] = useState("");
  const act = useAction();
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (catalog.data ?? []).filter((e) => !n || e.name.toLowerCase().includes(n) || (label(MUSCLE_LABEL, e.primary_muscle)).toLowerCase().includes(n)).slice(0, 40);
  }, [catalog.data, q]);

  const add = async (id: string) => {
    if (await act.run(() => api.addExerciseToWorkout(workoutId, id))) {
      onDone();
      onClose();
    }
  };

  return (
    <ModalDialog visible={visible} title="Añadir ejercicio" onClose={onClose}>
      <Input label="Buscar" value={q} onChangeText={setQ} hint="Nombre o músculo" />
      <ScrollView contentContainerStyle={{ gap: space[2] }} showsVerticalScrollIndicator={false} style={{ maxHeight: 360 }}>
        {catalog.loading && !catalog.data ? <Loading /> : null}
        {catalog.error ? <Alert tone="danger">{catalog.error}</Alert> : null}
        {shown.length === 0 && !catalog.loading ? <Muted>Ningún ejercicio coincide.</Muted> : null}
        {shown.map((e) => (
          <Pressable
            key={e.id}
            accessibilityRole="button"
            disabled={act.busy}
            onPress={() => void add(e.id)}
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 52, paddingHorizontal: space[3], borderRadius: radius.lg, borderWidth: 1, borderColor: color.border, backgroundColor: pressed ? alpha(colors.primary, 0.1) : color["surface-raised"], opacity: act.busy ? 0.6 : 1 })}
          >
            <Text style={{ flex: 1, color: colors.text, fontFamily: fontFamily.bodyMedium, fontSize: 15 }}>{`${e.name} · ${label(MUSCLE_LABEL, e.primary_muscle)}`}</Text>
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: alpha(colors.primary, 0.16), alignItems: "center", justifyContent: "center" }}>
              <Icon name="plus" size={16} tint={colors.primary} />
            </View>
          </Pressable>
        ))}
        {act.error ? <Alert tone="danger">{act.error}</Alert> : null}
      </ScrollView>
    </ModalDialog>
  );
}
