import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { Button, Muted } from "../ui";
import { space } from "../theme/tokens";
import type { CardioBlock, WarmupMove } from "../api";

/** Bloque plegado, para no alargar la pantalla. */
function Fold({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: space[1] }}>
      <Button variant="ghost" size="xs" icon={open ? "chevron-up" : "chevron-down"} accessibilityLabel={title} onPress={() => setOpen(!open)}>
        {title}
      </Button>
      {open ? <View style={{ gap: space[1], paddingHorizontal: space[2] }}>{children}</View> : null}
    </View>
  );
}

/** Calentamiento y activación antes de las series de fuerza. Es una guía: no se registra. */
export function WarmupSection({ items }: { items?: WarmupMove[] }) {
  if (!items?.length) return null;
  return (
    <Fold title="Calentamiento y activación">
      {items.map((m) => <Muted key={m.name}>{`• ${m.name}: ${m.detail}`}</Muted>)}
    </Fold>
  );
}

/** Cardio al terminar la fuerza, con el tiempo que sobra de la sesión. Es una guía: no se registra. */
export function CardioSection({ cardio }: { cardio?: CardioBlock | null }) {
  if (!cardio) return null;
  return (
    <Fold title={`Cardio final · ${cardio.minutes} min, intensidad ${cardio.intensity}`}>
      <Muted>{cardio.how}</Muted>
      <Muted>{`Elige uno: ${cardio.options.join(", ")}.`}</Muted>
    </Fold>
  );
}
