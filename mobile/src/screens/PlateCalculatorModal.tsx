import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { Alert, Chip, Field, Input, ModalDialog, Muted } from "../ui";
import { BAR_WEIGHTS, formatPlates, plateBreakdown } from "../lib/liveWorkout";
import { radius, space } from "../theme/tokens";
import { alpha, fontFamily } from "../theme/typography";
import { useBrand } from "../brand";

/** Calculadora rápida de discos: peso total + barra → discos por lado. */
export function PlateCalculatorModal({ visible, initialWeight, onClose }: { visible: boolean; initialWeight: number; onClose: () => void }) {
  const [total, setTotal] = useState(String(initialWeight || ""));
  const { colors } = useBrand();
  const [bar, setBar] = useState<number>(20);
  useEffect(() => { if (visible) setTotal(initialWeight ? String(initialWeight) : ""); }, [visible, initialWeight]);

  const w = Number(total.replace(",", "."));
  const res = plateBreakdown(w, bar);
  return (
    <ModalDialog visible={visible} title="Calculadora de discos" onClose={onClose}>
      <View style={{ gap: space[3] }}>
        <Input label="Peso total (kg)" value={total} keyboardType="decimal-pad" onChangeText={setTotal} hint="Incluye la barra" />
        <Field label="Barra">
          <View style={{ flexDirection: "row", gap: space[2] }}>
            {BAR_WEIGHTS.map((b) => <Chip key={b} label={`${b} kg`} radio selected={bar === b} onPress={() => setBar(b)} />)}
          </View>
        </Field>
        {w > 0 && !res.valid ? <Alert tone="warning">{`El peso total debe ser al menos el de la barra (${bar} kg).`}</Alert> : null}
        {res.valid ? (
          <View style={{ backgroundColor: alpha(colors.primary, 0.1), borderColor: alpha(colors.primary, 0.5), borderWidth: 1, borderRadius: radius.lg, padding: space[4], gap: space[1] }}>
            <Muted>Por cada lado:</Muted>
            <Text accessibilityLabel={`Discos por lado: ${formatPlates(res)}`} style={{ color: colors.text, fontFamily: fontFamily.heading, fontSize: 24 }}>
              {formatPlates(res)}
            </Text>
            {res.remainderKg !== 0 ? <Muted>{`Con los discos habituales se carga ${res.loadedKg} kg (${res.remainderKg} kg de diferencia).`}</Muted> : null}
          </View>
        ) : null}
      </View>
    </ModalDialog>
  );
}
