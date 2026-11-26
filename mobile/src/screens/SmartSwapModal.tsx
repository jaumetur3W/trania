import { ScrollView, View } from "react-native";
import { Alert, Badge, Button, Card, Loading, ModalDialog, Muted } from "../ui";
import { useSession } from "../session";
import { useAction, useLoad } from "../lib/useLoad";
import { EQUIPMENT, label } from "../lib/labels";
import { space } from "../theme/tokens";
import type { ExerciseLog } from "../api";

/** Smart Swap: alternativas ordenadas por el motor según el material operativo del gimnasio, cada una con su motivo. */
export function SmartSwapModal({
  visible,
  exerciseLog,
  workoutId,
  onDone,
  onClose,
}: {
  visible: boolean;
  exerciseLog: ExerciseLog;
  workoutId: string;
  onDone: () => void;
  onClose: () => void;
}) {
  const { api } = useSession();
  const swap = useLoad(() => (visible ? api.swapOptions(exerciseLog.id) : Promise.resolve(null)), [api, exerciseLog.id, visible]);
  const act = useAction();

  const choose = async (exerciseId: string) => {
    if (await act.run(() => api.substituteExercise(workoutId, exerciseLog.id, exerciseId))) {
      onDone();
      onClose();
    }
  };

  const d = swap.data;
  return (
    <ModalDialog visible={visible} title="Smart Swap" onClose={onClose}>
      <ScrollView contentContainerStyle={{ gap: space[3] }} showsVerticalScrollIndicator={false}>
        {swap.loading && !d ? <Loading /> : null}
        {swap.error ? <Alert tone="danger">{swap.error}</Alert> : null}
        {d?.equipment_incident ? (
          <Alert tone="warning">
            {`Incidencia en el gimnasio: ${d.out_of_service.join(", ") || "equipo"} fuera de servicio. Te proponemos alternativas con material operativo.`}
          </Alert>
        ) : d ? (
          <Muted>{`Alternativas a ${d.current_exercise_name} según tu material y limitaciones, ordenadas por similitud.`}</Muted>
        ) : null}
        {d && d.options.length === 0 ? <Muted>No hay alternativas compatibles con el material operativo ahora mismo.</Muted> : null}
        {d?.options.map((o) => (
          <Card key={o.exercise_id}>
            <View style={{ gap: space[2] }}>
              <View style={{ flexDirection: "row", gap: space[2], flexWrap: "wrap", alignItems: "center" }}>
                <Badge tone={o.same_pattern && o.same_primary ? "success" : "info"}>
                  {o.same_pattern && o.same_primary ? "Mismo patrón" : o.same_pattern ? "Patrón similar" : "Mismo músculo"}
                </Badge>
                {o.free_weight ? <Badge tone="neutral">Peso libre</Badge> : null}
                <Muted>{o.equipment.map((e) => label(EQUIPMENT, e)).join(" · ")}</Muted>
              </View>
              {o.reasons.map((r, i) => <Muted key={i}>• {r}</Muted>)}
              <Button size="md" busy={act.busy} onPress={() => void choose(o.exercise_id)} accessibilityLabel={`Usar ${o.name}`}>
                {o.name}
              </Button>
            </View>
          </Card>
        ))}
        {act.error ? <Alert tone="danger">{act.error}</Alert> : null}
      </ScrollView>
    </ModalDialog>
  );
}
