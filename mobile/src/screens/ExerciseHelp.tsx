import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Icon } from "../ui";
import { HELP_QUESTION, HELP_SHORT, HELP_TOPICS, explain, type HelpCtx, type HelpTopic } from "../lib/explain";
import { useBrand } from "../brand";
import { color, radius, space } from "../theme/tokens";
import { fontFamily } from "../theme/typography";

/** Los «?» de un ejercicio: botones con las dudas de siempre (por qué este ejercicio, series y repeticiones, RIR, descanso, peso).
 *  Al pulsar uno se abre su respuesta debajo; pulsarlo de nuevo la cierra. Con `collapsible` empieza como un solo «?». */
export function ExerciseHelp({ name, ctx, topics = HELP_TOPICS, collapsible = false }: { name: string; ctx: HelpCtx; topics?: HelpTopic[]; collapsible?: boolean }) {
  const { colors } = useBrand();
  const [shown, setShown] = useState(!collapsible);
  const [open, setOpen] = useState<HelpTopic | null>(null);

  if (!shown) {
    return (
      <View style={{ flexDirection: "row" }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Ayuda sobre ${name}`} accessibilityState={{ expanded: false }} hitSlop={8} onPress={() => setShown(true)} style={chip.icon}>
          <Icon name="help-circle" size={16} />
        </Pressable>
      </View>
    );
  }

  return (
    <View style={{ gap: space[2] }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2], alignItems: "center" }} accessibilityRole="toolbar" accessibilityLabel={`Ayuda sobre ${name}`}>
        {topics.map((t) => {
          const on = open === t;
          return (
            <Pressable
              key={t}
              accessibilityRole="button"
              accessibilityLabel={`${HELP_QUESTION[t]} (${name})`}
              accessibilityState={{ expanded: on }}
              hitSlop={4}
              onPress={() => setOpen(on ? null : t)}
              style={[chip.base, on && { borderColor: colors.primary, backgroundColor: `${colors.primary}1F` }]}
            >
              <Icon name="help-circle" size={14} tint={on ? colors.primary : color["text-secondary"]} />
              <Text style={[chip.text, on && { color: colors.primary }]}>{HELP_SHORT[t]}</Text>
            </Pressable>
          );
        })}
        {collapsible ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Ocultar la ayuda sobre ${name}`} hitSlop={8} onPress={() => { setShown(false); setOpen(null); }} style={chip.icon}>
            <Icon name="x" size={16} />
          </Pressable>
        ) : null}
      </View>
      {open ? (
        <View accessibilityLabel={HELP_QUESTION[open]} style={{ gap: space[2], padding: space[3], borderRadius: radius.md, backgroundColor: color["surface-raised"], borderLeftWidth: 3, borderLeftColor: colors.primary }}>
          <Text style={{ color: colors.text, fontFamily: fontFamily.bodyBold, fontSize: 14 }}>{HELP_QUESTION[open]}</Text>
          {explain(open, ctx).map((p, i) => (
            <Text key={i} style={{ color: colors.text, fontFamily: fontFamily.body, fontSize: 14, lineHeight: 20 }}>{p}</Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const chip = {
  base: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6, minHeight: 36, paddingHorizontal: space[3], borderRadius: radius.pill, borderWidth: 1, borderColor: color.border },
  text: { color: color["text-secondary"], fontFamily: fontFamily.bodyMedium, fontSize: 13 },
  icon: { width: 36, height: 36, alignItems: "center" as const, justifyContent: "center" as const },
};
