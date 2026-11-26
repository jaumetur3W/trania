import { useMemo, useState } from "react";
import { ScrollView } from "react-native";
import { Alert, Button, Input, Loading, ModalDialog, Muted } from "../ui";
import { useSession } from "../session";
import { useAction, useLoad } from "../lib/useLoad";
import { MUSCLE_LABEL, label } from "../lib/labels";
import { space } from "../theme/tokens";

/** Añade un ejercicio del catálogo a un entrenamiento libre en curso. */
export function AddExerciseModal({ visible, workoutId, onDone, onClose }: { visible: boolean; workoutId: string; onDone: () => void; onClose: () => void }) {
  const { api } = useSession();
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
          <Button key={e.id} variant="secondary" size="md" busy={act.busy} onPress={() => void add(e.id)}>
            {`${e.name} · ${label(MUSCLE_LABEL, e.primary_muscle)}`}
          </Button>
        ))}
        {act.error ? <Alert tone="danger">{act.error}</Alert> : null}
      </ScrollView>
    </ModalDialog>
  );
}
