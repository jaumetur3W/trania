import type { ReactNode } from "react";
import { Image, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { space } from "../theme/tokens";
import { alpha } from "../theme/typography";
import { Heading, Muted } from "./index";
import { useBrand } from "../brand";

/** Contenedor de pantalla con cabecera, scroll y pull-to-refresh adaptado a la marca del gimnasio. */
export function Screen({
  title,
  subtitle,
  children,
  onRefresh,
  refreshing,
  showBrand = true,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  showBrand?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { colors, brandName, logoUrl } = useBrand();

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
    {/* resplandor de marca detrás de la cabecera: da profundidad sin añadir colores nuevos */}
    <View pointerEvents="none" style={[s.glow, { backgroundColor: alpha(colors.primary, 0.07), top: -150 + insets.top }]} />
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={[s.content, { paddingTop: insets.top + space[4] }]}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={Boolean(refreshing)}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
          />
        ) : undefined
      }
    >
      <View style={{ gap: 4 }}>
        {showBrand && (logoUrl ? (
          <Image
            source={{ uri: logoUrl }}
            style={{ width: 120, height: 32, resizeMode: "contain", marginBottom: 4 }}
            accessibilityLabel={brandName}
          />
        ) : brandName && brandName !== "TranIA" ? (
          <Muted style={{ color: colors.primary, fontWeight: "700", textTransform: "uppercase", fontSize: 11, letterSpacing: 1 }}>
            {brandName}
          </Muted>
        ) : null)}
        <Heading>{title}</Heading>
        {subtitle ? <Muted>{subtitle}</Muted> : null}
      </View>
      {children}
    </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  content: { padding: space[4], gap: space[4], paddingBottom: space[6] },
  glow: { position: "absolute", right: -120, width: 320, height: 320, borderRadius: 160 },
});
