import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useBrand } from "../brand";
import { color, radius, space } from "../theme/tokens";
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
    <View style={s.container} accessibilityRole="tablist" accessibilityLabel={ariaLabel}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.scrollContent}
      >
        {items.map((item) => {
          const isActive = item.key === activeKey;
          return (
            <TouchableOpacity
              key={item.key}
              onPress={() => onChange(item.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={`${item.label}${isActive ? ", activo" : ""}`}
              style={[
                s.tab,
                isActive && {
                  backgroundColor: colors.primary,
                  borderColor: colors.primary,
                },
              ]}
              activeOpacity={0.8}
            >
              {item.icon ? (
                <Icon
                  name={item.icon}
                  size={16}
                  tint={isActive ? colors.buttonText : color["text-secondary"]}
                />
              ) : null}
              <Text
                style={[
                  s.tabText,
                  isActive
                    ? { color: colors.buttonText, fontFamily: fontFamily.bodyBold }
                    : { color: color["text-secondary"] },
                ]}
              >
                {item.label}
              </Text>
              {item.badge !== undefined && item.badge !== null ? (
                <View
                  style={[
                    s.badge,
                    {
                      backgroundColor: isActive
                        ? colors.buttonText
                        : color["surface-raised"],
                    },
                  ]}
                >
                  <Text
                    style={[
                      s.badgeText,
                      { color: isActive ? colors.primary : color["text-primary"] },
                    ]}
                  >
                    {item.badge}
                  </Text>
                </View>
              ) : null}
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    marginBottom: space[3],
    marginHorizontal: -space[4],
  },
  scrollContent: {
    paddingHorizontal: space[4],
    flexDirection: "row",
    gap: space[2],
  },
  tab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.surface,
    minHeight: 38,
  },
  tabText: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 13,
  },
  badge: {
    borderRadius: radius.pill,
    paddingHorizontal: 6,
    paddingVertical: 1,
    minWidth: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    fontFamily: fontFamily.heading,
    fontSize: 11,
    fontWeight: "700",
  },
});
