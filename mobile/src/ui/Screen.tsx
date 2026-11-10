import type { ReactNode } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color, space } from "../theme/tokens";
import { Heading, Muted } from "./index";

/** Contenedor de pantalla con cabecera, scroll y pull-to-refresh. */
export function Screen({ title, subtitle, children, onRefresh, refreshing }: { title: string; subtitle?: string; children: ReactNode; onRefresh?: () => void; refreshing?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ backgroundColor: color.background }}
      contentContainerStyle={[s.content, { paddingTop: insets.top + space[4] }]}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={color.primary} colors={[color.primary]} progressBackgroundColor={color.surface} /> : undefined}
    >
      <View style={{ gap: 4 }}><Heading>{title}</Heading>{subtitle ? <Muted>{subtitle}</Muted> : null}</View>
      {children}
    </ScrollView>
  );
}
const s = StyleSheet.create({ content: { padding: space[4], gap: space[4], paddingBottom: space[7] } });
