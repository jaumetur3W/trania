import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useBrand } from "../brand";
import { color, radius } from "../theme/tokens";
import { fontFamily } from "../theme/typography";
import { Icon, type IconName } from "./index";

export interface SegmentItem<T extends string = string> {
  key: T;
  label: string;
  icon?: IconName;
  badge?: string | number;
}

interface SegmentedNavProps<T extends string = string> {
  items: SegmentItem<T>[];
  activeKey: T;
  onChange: (key: T) => void;
  ariaLabel?: string;
}

export function SegmentedNav<T extends string = string>({
  items,
  activeKey,
  onChange,
  ariaLabel = "Subapartados de navegación",
}: SegmentedNavProps<T>) {
  const { colors } = useBrand();

  return (
    <View style={[s.track, { backgroundColor: colors.surface, borderColor: colors.border }]} accessibilityRole="tablist" accessibilityLabel={ariaLabel}>
      {items.map((item) => {
        const isActive = item.key === activeKey;
        return (
          <TouchableOpacity
            key={item.key}
            onPress={() => onChange(item.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={`${item.label}${isActive ? ", activo" : ""}`}
            style={[s.tab, isActive && { backgroundColor: colors.primary }]}
            activeOpacity={0.8}
          >
            {item.icon ? <Icon name={item.icon} size={15} tint={isActive ? colors.buttonText : colors.muted} /> : null}
            <Text
              numberOfLines={2}
              style={[s.tabText, isActive ? { color: colors.buttonText, fontFamily: fontFamily.bodyBold } : { color: colors.muted }]}
            >
              {item.label}
            </Text>
            {item.badge !== undefined && item.badge !== null ? (
              <View style={[s.badge, { backgroundColor: isActive ? colors.buttonText : color["surface-raised"] }]}>
                <Text style={[s.badgeText, { color: isActive ? colors.primary : color["text-primary"] }]}>{item.badge}</Text>
              </View>
            ) : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  // Control segmentado tipo «carril»: las opciones se reparten el ancho y la activa se rellena con el color de marca
  track: {
    flexDirection: "row",
    padding: 4,
    gap: 2,
    borderRadius: radius.xl + 4,
    borderWidth: 1,
  },
  tab: {
    flex: 1,
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderRadius: radius.xl,
    minHeight: 54,
  },
  tabText: { fontFamily: fontFamily.bodyMedium, fontSize: 12, lineHeight: 15, textAlign: "center" },
  badge: { position: "absolute", top: 4, right: 6, borderRadius: radius.pill, paddingHorizontal: 6, paddingVertical: 1, minWidth: 18, alignItems: "center", justifyContent: "center" },
  badgeText: { fontFamily: fontFamily.heading, fontSize: 11 },
});
