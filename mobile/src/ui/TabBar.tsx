import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Keyboard, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBrand } from "../brand";
import { useSession } from "../session";
import { color, radius, space } from "../theme/tokens";
import { alpha, fontFamily } from "../theme/typography";

const PAD = space[1];
const GAP = 4;

/** ¿Hay un entrenamiento abierto? Se consulta al cambiar de pestaña. Fuera de una sesión (tests) no hace nada. */
function useLiveWorkout(focusIndex: number): boolean {
  let api: ReturnType<typeof useSession>["api"] | null = null;
  try { api = useSession().api; } catch { /* sin SessionProvider */ }
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!api) return;
    let off = false;
    api.currentWorkout().then((w) => { if (!off) setLive(Boolean(w)); }).catch(() => { if (!off) setLive(false); });
    return () => { off = true; };
  }, [api, focusIndex]);
  return live;
}

/** Barra inferior «flotante»: píldora elevada con un indicador que se desliza hasta la pestaña activa, etiqueta visible
 *  solo en ella, punto de aviso en «Entrenar» si hay una sesión abierta, y oculta mientras se escribe con el teclado. */
export function TabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useBrand();
  const live = useLiveWorkout(state.index);

  // Con el teclado abierto la barra solo estorba (en Android sube sobre él)
  const [kbd, setKbd] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", () => setKbd(true));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKbd(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  // Indicador deslizante: una sola píldora que se mueve entre pestañas
  const [width, setWidth] = useState(0);
  const count = state.routes.length;
  const itemW = width > 0 ? (width - PAD * 2 - GAP * (count - 1)) / count : 0;
  const x = useRef(new Animated.Value(0)).current;
  const placed = useRef(false);
  useEffect(() => {
    if (!itemW) return;
    const to = state.index * (itemW + GAP);
    if (!placed.current) { x.setValue(to); placed.current = true; return; }
    Animated.spring(x, { toValue: to, useNativeDriver: true, speed: 18, bounciness: 6 }).start();
  }, [state.index, itemW, x]);

  if (kbd) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[s.wrap, { paddingBottom: Math.max(insets.bottom, space[2]), backgroundColor: colors.background }]}
    >
      <View
        style={[s.bar, { backgroundColor: colors.surface, borderColor: colors.border }]}
        accessibilityRole="tablist"
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      >
        {itemW > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[s.pill, { width: itemW, backgroundColor: alpha(colors.primary, 0.16), borderColor: alpha(colors.primary, 0.35), transform: [{ translateX: x }] }]}
          />
        ) : null}
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const focused = state.index === index;
          const label = typeof options.tabBarLabel === "string" ? options.tabBarLabel : options.title ?? route.name;
          const onPress = () => {
            const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
          };
          const onLongPress = () => navigation.emit({ type: "tabLongPress", target: route.key });
          const showLive = live && route.name === "Entrenar" && !focused;
          return (
            <TabItem
              key={route.key}
              focused={focused}
              label={label}
              accessibilityLabel={`${options.tabBarAccessibilityLabel ?? label}${showLive ? ", sesión en curso" : ""}`}
              tint={focused ? colors.primary : colors.muted}
              icon={options.tabBarIcon?.({ focused, color: focused ? colors.primary : colors.muted, size: 22 })}
              dot={showLive ? colors.accent : null}
              onPress={onPress}
              onLongPress={onLongPress}
            />
          );
        })}
      </View>
    </View>
  );
}

function TabItem({ focused, label, accessibilityLabel, tint, icon, dot, onPress, onLongPress }: {
  focused: boolean; label: string; accessibilityLabel: string; tint: string;
  icon: React.ReactNode; dot: string | null; onPress: () => void; onLongPress: () => void;
}) {
  const on = useRef(new Animated.Value(focused ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(on, { toValue: focused ? 1 : 0, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [focused, on]);
  const lift = on.interpolate({ inputRange: [0, 1], outputRange: [0, -1] });

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="tab"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: focused }}
      style={({ pressed }) => [s.item, pressed && { opacity: 0.7 }]}
    >
      <Animated.View style={{ transform: [{ translateY: lift }] }}>
        {icon}
        {dot ? <View style={[s.dot, { backgroundColor: dot, borderColor: color.surface }]} /> : null}
      </Animated.View>
      <Text numberOfLines={1} style={[s.label, { color: tint, fontFamily: focused ? fontFamily.bodyBold : fontFamily.bodyMedium }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: { paddingHorizontal: space[3], paddingTop: space[2] },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: GAP,
    borderRadius: radius.xl,
    borderWidth: 1,
    padding: PAD,
    ...Platform.select({
      ios: { shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
      default: { elevation: 10 },
    }),
  },
  pill: { position: "absolute", left: PAD, top: PAD, bottom: PAD, borderRadius: radius.lg, borderWidth: 1 },
  item: { flex: 1, minHeight: 56, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: radius.lg },
  dot: { position: "absolute", top: -2, right: -4, width: 9, height: 9, borderRadius: 5, borderWidth: 1.5 },
  label: { fontSize: 11, letterSpacing: 0.1 },
});
