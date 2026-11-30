import { useState } from "react";
import { View } from "react-native";
import { Alert, Button, Chip, Input, Muted } from "../ui";
import { useSession } from "../session";
import { useAction } from "../lib/useLoad";
import { EQUIPMENT, MUSCLE } from "../lib/labels";
import { space } from "../theme/tokens";
import type { ExerciseCatalogItem } from "../api";

const TYPES = [
  { key: "compound", label: "Compuesto" },
  { key: "isolation", label: "Aislamiento" },
] as const;

/** Crear un ejercicio que no está en la biblioteca. Es privado; TranIA lo revisa para ampliar el catálogo general. */
export function CustomExerciseForm({ initialName, onCreated, onCancel }: { initialName: string; onCreated: (e: ExerciseCatalogItem) => void; onCancel: () => void }) {
  const { api } = useSession();
  const [name, setName] = useState(initialName);
  const [muscle, setMuscle] = useState("");
  const [type, setType] = useState<"compound" | "isolation" | null>(null);
  const [equipment, setEquipment] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const act = useAction();
  const complete = name.trim().length >= 2 && muscle !== "" && type !== null && equipment.length > 0;
  const chips = { flexDirection: "row", flexWrap: "wrap", gap: space[1] } as const;

  const create = async () => {
    if (!type) return;
    let created: ExerciseCatalogItem | null = null;
    const ok = await act.run(async () => {
      created = await api.createExercise({ name, primary_muscle: muscle, exercise_type: type, equipment, description: description.trim() || null });
    });
    if (ok && created) onCreated(created);
  };

  return (
    <View style={{ gap: space[2] }} accessibilityLabel="Nuevo ejercicio propio">
      <Input label="Nombre del ejercicio" value={name} maxLength={100} onChangeText={setName} />
      <Muted>Músculo principal</Muted>
      <View style={chips}>
        {Object.entries(MUSCLE).map(([k, v]) => <Chip key={k} label={v} selected={muscle === k} onPress={() => setMuscle(k)} radio />)}
      </View>
      <Muted>Tipo (compuesto: mueve varias articulaciones)</Muted>
      <View style={chips}>
        {TYPES.map((t) => <Chip key={t.key} label={t.label} selected={type === t.key} onPress={() => setType(t.key)} radio />)}
      </View>
      <Muted>Material</Muted>
      <View style={chips}>
        {Object.entries(EQUIPMENT).map(([k, v]) => (
          <Chip key={k} label={v} selected={equipment.includes(k)} onPress={() => setEquipment((l) => (l.includes(k) ? l.filter((x) => x !== k) : [...l, k]))} />
        ))}
      </View>
      <Input label="Cómo se hace (opcional)" value={description} maxLength={1000} multiline onChangeText={setDescription} />
      <Muted>De momento solo lo verás tú. Revisaremos el ejercicio para ampliar el catálogo general de TranIA: si lo publicamos, lo verán otras personas, sin tu nombre. No escribas datos personales.</Muted>
      {act.error ? <Alert tone="danger">{act.error}</Alert> : null}
      <Button size="md" busy={act.busy} disabled={!complete} onPress={() => void create()}>Crear y añadir</Button>
      <Button size="sm" variant="ghost" onPress={onCancel}>Volver</Button>
    </View>
  );
}
