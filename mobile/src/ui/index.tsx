import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator, Animated, Easing, Image, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from "react-native";
import Feather from "@expo/vector-icons/Feather";
import QRCode from "react-native-qrcode-svg";
import { useBrand } from "../brand";
import { color, radius, space } from "../theme/tokens";
import { alpha, fontFamily } from "../theme/typography";

export type IconName = keyof typeof Feather.glyphMap;
export const Icon = ({ name, size = 20, tint = color["text-secondary"] }: { name: IconName; size?: number; tint?: string }) => (
  <Feather name={name} size={size} color={tint} accessibilityElementsHidden importantForAccessibility="no" />
);

/* ---------- Texto ---------- */
export const Muted = ({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) => <Text style={[t.muted, style]}>{children}</Text>;
export const Heading = ({ children, level = 1, style }: { children: ReactNode; level?: 1 | 2 | 3; style?: StyleProp<TextStyle> }) => (
  <Text accessibilityRole="header" style={[level === 1 ? t.h1 : level === 2 ? t.h2 : t.h3, style]}>{children}</Text>
);
const t = StyleSheet.create({
  body: { color: color["text-primary"], fontFamily: fontFamily.body, fontSize: 15, lineHeight: 22 },
  muted: { color: color["text-secondary"], fontFamily: fontFamily.body, fontSize: 14, lineHeight: 20 },
  h1: { color: color["text-primary"], fontFamily: fontFamily.heading, fontSize: 28, lineHeight: 34 },
  h2: { color: color["text-primary"], fontFamily: fontFamily.heading, fontSize: 20, lineHeight: 26 },
  h3: { color: color["text-primary"], fontFamily: fontFamily.heading, fontSize: 17, lineHeight: 22 },
});

/* ---------- Button ---------- */
type Variant = "primary" | "secondary" | "ghost" | "danger";
export function Button({ children, onPress, variant = "primary", size = "md", icon, disabled, busy, accessibilityLabel, style }: {
  children?: ReactNode; onPress?: () => void; variant?: Variant; size?: "xs" | "sm" | "md" | "lg"; icon?: IconName;
  disabled?: boolean; busy?: boolean; accessibilityLabel?: string; style?: StyleProp<ViewStyle>;
}) {
  const off = Boolean(disabled || busy);
  const { colors } = useBrand();
  const isPrimary = variant === "primary";
  const fg = isPrimary ? colors.buttonText : variant === "danger" ? color.danger : variant === "ghost" ? color["text-secondary"] : color["text-primary"];
  const dynamicBg = isPrimary ? { backgroundColor: colors.button } : undefined;

  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled: off, busy: Boolean(busy) }}
      disabled={off} onPress={onPress} hitSlop={size === "xs" ? 6 : size === "sm" ? 4 : 0}
      style={({ pressed }) => [b.base, b[size], b[variant], dynamicBg, pressed && b.pressed, off && b.off, style]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} size={size === "xs" ? 15 : 18} tint={fg} /> : null}
      {children != null && <Text style={[b.label, size === "xs" && b.labelXs, { color: fg }]}>{children}</Text>}
    </Pressable>
  );
}
const b = StyleSheet.create({
  base: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space[2], borderRadius: radius.lg, borderWidth: 1, borderColor: "transparent", paddingHorizontal: space[4] },
  xs: { minHeight: 34, paddingHorizontal: space[3], gap: space[1] }, // el área táctil real es ≥44 px gracias a hitSlop
  sm: { minHeight: 44 }, md: { minHeight: 48 }, lg: { minHeight: 56, borderRadius: radius.xl },
  primary: { backgroundColor: color.primary, ...Platform.select({ ios: { shadowColor: color.primary, shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }, default: { elevation: 2 } }) },
  secondary: { backgroundColor: color.surface, borderColor: color.border },
  ghost: { backgroundColor: "transparent" },
  danger: { backgroundColor: "transparent", borderColor: alpha(color.danger, 0.5) },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  off: { opacity: 0.5 },
  label: { fontFamily: fontFamily.bodyBold, fontSize: 15 },
  labelXs: { fontSize: 13 },
});

/* ---------- Card / StatCard ---------- */
export function Card({ title, action, children, style, variant = "default" }: { title?: ReactNode; action?: ReactNode; children?: ReactNode; style?: StyleProp<ViewStyle>; variant?: "default" | "hero" }) {
  const { colors } = useBrand();
  return (
    <View style={[c.card, variant === "hero" && { backgroundColor: alpha(colors.primary, 0.08), borderColor: alpha(colors.primary, 0.55) }, style]}>
      {variant === "hero" && <View pointerEvents="none" style={[c.glow, { backgroundColor: alpha(colors.primary, 0.1) }]} />}
      {(title || action) && (
        <View style={c.head}>{typeof title === "string" ? <Heading level={2} style={{ flex: 1 }}>{title}</Heading> : title}{action}</View>
      )}
      {children}
    </View>
  );
}
export function StatCard({ label, value, hint, icon, tone, loading }: { label: string; value: ReactNode; hint?: ReactNode; icon?: IconName; tone?: "accent" | "info"; loading?: boolean }) {
  const tint = tone === "accent" ? color.primary : tone === "info" ? color.secondary : color["text-primary"];
  return (
    <View style={[c.card, { gap: space[2], flex: 1, minWidth: 140 }]} accessible accessibilityLabel={loading ? `${label}: cargando` : `${label}: ${typeof value === "string" || typeof value === "number" ? value : ""}${typeof hint === "string" ? `. ${hint}` : ""}`}>
      <View style={c.statLabel}>{icon && <Icon name={icon} size={16} />}<Muted style={{ fontSize: 13 }}>{label}</Muted></View>
      {loading ? <Skeleton width="55%" height={28} /> : <Text style={[c.statValue, { color: tint }]} numberOfLines={2}>{value}</Text>}
      {loading ? <Skeleton width="75%" height={12} /> : hint != null ? <Muted style={{ fontSize: 13 }}>{hint}</Muted> : null}
    </View>
  );
}

/* ---------- Skeleton (contenedores primero para evitar saltos al navegar) ---------- */
export function Skeleton({ width = "100%", height = 14, r = radius.sm, style }: {
  width?: number | `${number}%`; height?: number; r?: number; style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      aria-hidden
      style={[
        { width, height, borderRadius: r, backgroundColor: color["surface-raised"] },
        style,
      ]}
    />
  );
}

export function SkeletonLines({ lines = 3, widths }: { lines?: number; widths?: (`${number}%` | number)[] }) {
  const defaults: (`${number}%`)[] = ["100%", "84%", "68%", "90%"];
  return (
    <View style={{ gap: space[2] }} aria-hidden>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} width={widths?.[i] ?? defaults[i % defaults.length]} height={14} />
      ))}
    </View>
  );
}
const c = StyleSheet.create({
  card: {
    backgroundColor: color.surface, borderColor: color.border, borderWidth: 1, borderRadius: radius.xl, padding: space[4], gap: space[3], overflow: "hidden",
    ...Platform.select({ ios: { shadowColor: "#000", shadowOpacity: 0.22, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }, default: { elevation: 3 } }),
  },
  glow: { position: "absolute", top: -60, right: -50, width: 180, height: 180, borderRadius: 90 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[3] },
  statLabel: { flexDirection: "row", alignItems: "center", gap: space[2] },
  statValue: { fontFamily: fontFamily.heading, fontSize: 28, lineHeight: 32, fontVariant: ["tabular-nums"] },
});

/* ---------- Campos ---------- */
export function Field({ label, error, children }: { label: string; error?: string | null; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={f.label}>{label}</Text>
      {children}
      {error ? <Text style={f.err} accessibilityRole="alert">{error}</Text> : null}
    </View>
  );
}
export function Input({ label, error, hint, style, ...p }: TextInputProps & { label?: string; error?: string | null; hint?: string | null }) {
  const input = (
    <TextInput accessibilityLabel={label ?? "Campo de texto"} placeholderTextColor={color["text-secondary"]} selectionColor={color.primary} style={[f.input, p.multiline && f.multi, style]} {...p} />
  );
  if (!label) return input;
  return (
    <Field label={label} error={error}>
      {input}
      {hint ? <Text style={{ color: color["text-secondary"], fontSize: 12, marginTop: 2 }}>{hint}</Text> : null}
    </Field>
  );
}
/** Campo de contraseña con un ojo para verla u ocultarla mientras se escribe. Oculta por defecto. */
export function PasswordInput({ label, error, hint, style, ...p }: Omit<TextInputProps, "secureTextEntry"> & { label?: string; error?: string | null; hint?: string | null }) {
  const [visible, setVisible] = useState(false);
  const field = (
    <View>
      <Input {...p} accessibilityLabel={label ?? "Contraseña"} secureTextEntry={!visible} autoCorrect={false} autoCapitalize="none" style={[{ paddingRight: 52 }, style]} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
        hitSlop={6}
        onPress={() => setVisible((v) => !v)}
        style={{ position: "absolute", right: 2, top: 0, bottom: 0, width: 48, alignItems: "center", justifyContent: "center" }}
      >
        <Icon name={visible ? "eye-off" : "eye"} size={20} />
      </Pressable>
    </View>
  );
  if (!label) return field;
  return (
    <Field label={label} error={error}>
      {field}
      {hint ? <Text style={{ color: color["text-secondary"], fontSize: 12, marginTop: 2 }}>{hint}</Text> : null}
    </Field>
  );
}
const f = StyleSheet.create({
  label: { color: color["text-secondary"], fontFamily: fontFamily.bodyMedium, fontSize: 13 },
  err: { color: color.danger, fontFamily: fontFamily.body, fontSize: 13 },
  input: { minHeight: 48, borderRadius: radius.md, backgroundColor: color.background, borderColor: color.border, borderWidth: 1, color: color["text-primary"], fontFamily: fontFamily.body, fontSize: 16, paddingHorizontal: space[3] },
  multi: { minHeight: 96, paddingTop: space[3], textAlignVertical: "top" },
});

/** Opción seleccionable (chip). `radio` para selección única. */
export function Chip({ label, selected, onPress, radio }: { label: string; selected: boolean; onPress: () => void; radio?: boolean }) {
  return (
    <Pressable
      onPress={onPress} accessibilityRole={radio ? "radio" : "checkbox"} accessibilityState={radio ? { selected } : { checked: selected }} accessibilityLabel={label}
      style={[ch.base, selected && ch.on]}
    >
      <Text style={[ch.text, selected && { color: color.primary }]}>{label}</Text>
    </Pressable>
  );
}
const ch = StyleSheet.create({
  base: { minHeight: 44, paddingHorizontal: space[4], borderRadius: radius.pill, borderWidth: 1, borderColor: color.border, justifyContent: "center", backgroundColor: color.background },
  on: { borderColor: color.primary, backgroundColor: alpha(color.primary, 0.12) },
  text: { color: color["text-primary"], fontFamily: fontFamily.bodyMedium, fontSize: 14 },
});

/* ---------- Badge / ProgressBar / Alert ---------- */
export type Tone = "success" | "warning" | "info" | "danger" | "primary" | "neutral";
const toneColor: Record<Tone, string> = { success: color.success, warning: color.warning, info: color.secondary, danger: color.danger, primary: color.primary, neutral: color["text-secondary"] };
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: string }) {
  const tint = toneColor[tone];
  return (
    <View style={[bd.base, { backgroundColor: tone === "neutral" ? color["surface-raised"] : alpha(tint, 0.14) }]} accessible accessibilityLabel={children}>
      <View style={[bd.dot, { backgroundColor: tint }]} /><Text numberOfLines={1} style={[bd.text, { color: tint }]}>{children}</Text>
    </View>
  );
}
const bd = StyleSheet.create({
  base: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill, alignSelf: "flex-start", flexShrink: 0 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  text: { fontFamily: fontFamily.bodyBold, fontSize: 12 },
});

export function ProgressBar({ value, max = 100, tone, label }: { value: number; max?: number; tone?: "info"; label: string }) {
  const pct = Math.max(0, Math.min(100, max ? (value / max) * 100 : 0));
  const w = useRef(new Animated.Value(pct)).current;
  const last = useRef(pct);
  useEffect(() => { if (last.current === pct) return; last.current = pct; Animated.timing(w, { toValue: pct, duration: 300, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(); }, [pct, w]);
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max, now: Math.round(value) }} style={pb.track}>
      <Animated.View style={[pb.fill, { backgroundColor: tone === "info" ? color.secondary : color.primary, width: w.interpolate({ inputRange: [0, 100], outputRange: ["0%", "100%"] }) }]} />
    </View>
  );
}
const pb = StyleSheet.create({
  track: { height: 8, borderRadius: radius.pill, backgroundColor: color["surface-raised"], overflow: "hidden" },
  fill: { height: "100%", borderRadius: radius.pill },
});

export function Alert({ tone = "info", children }: { tone?: "info" | "warning" | "danger" | "success"; children: ReactNode }) {
  const tint = toneColor[tone];
  return (
    <View accessible accessibilityRole={tone === "danger" ? "alert" : undefined} accessibilityLiveRegion={tone === "danger" ? "assertive" : "polite"}
      style={[al.base, { borderColor: alpha(tint, 0.4), backgroundColor: alpha(tint, 0.08) }]}>
      <Icon name={tone === "success" ? "check-circle" : "alert-circle"} size={18} tint={tint} />
      <Text style={[al.text, { color: tint }]}>{children}</Text>
    </View>
  );
}
const al = StyleSheet.create({
  base: { flexDirection: "row", gap: space[3], alignItems: "flex-start", padding: space[3], borderRadius: radius.md, borderWidth: 1 },
  text: { flex: 1, fontFamily: fontFamily.body, fontSize: 14, lineHeight: 20 },
});

export const Empty = ({ icon = "inbox", children }: { icon?: IconName; children: ReactNode }) => (
  <View style={{ alignItems: "center", gap: space[2], padding: space[5] }}>
    <Icon name={icon} size={28} /><Muted style={{ textAlign: "center" }}>{children}</Muted>
  </View>
);

export const Loading = ({ label = "Cargando…" }: { label?: string }) => (
  <View style={{ alignItems: "center", padding: space[5] }} accessibilityLabel={label} accessibilityRole="progressbar"><ActivityIndicator color={color.primary} /></View>
);

/* ---------- QR (fondo blanco obligatorio para que los lectores lo reconozcan) ---------- */
const QR_BG = "#FFFFFF";
const QR_FG = "#000000";
export function QrCode({ value, size = 200, label }: { value: unknown; size?: number; label: string }) {
  const [open, setOpen] = useState(false);
  const Brightness = (() => { try { return require("expo-brightness"); } catch { return null; } })();
  const KeepAwake = (() => { try { return require("expo-keep-awake"); } catch { return null; } })();

  useEffect(() => {
    if (!open) return;
    if (Brightness?.setSystemBrightnessAsync) {
      let mounted = true;
      Brightness.setSystemBrightnessAsync(1).catch(() => undefined);
      return () => { if (mounted) { void Brightness.setSystemBrightnessAsync(0.5).catch(() => undefined); } };
    }
    return undefined;
  }, [open, Brightness]);

  useEffect(() => {
    if (!open || !KeepAwake) return;
    KeepAwake.activateKeepAwake();
    return () => { KeepAwake.deactivateKeepAwake(); };
  }, [open, KeepAwake]);

  if (typeof value !== "string" || !value) return <Muted>QR no disponible</Muted>;
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={label} style={{ alignSelf: "center" }}>
        <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ backgroundColor: QR_BG, padding: space[3], borderRadius: radius.md }}>
          <QRCode value={value} size={size} backgroundColor={QR_BG} color={QR_FG} ecl="M" />
        </View>
      </Pressable>
      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={qrModal.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={qrModal.card} onPress={() => undefined}>
            <Text style={qrModal.title}>Código de acceso</Text>
            <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ backgroundColor: QR_BG, padding: space[4], borderRadius: radius.lg, alignSelf: "center" }}>
              <QRCode value={value} size={260} backgroundColor={QR_BG} color={QR_FG} ecl="M" />
            </View>
            <Text style={qrModal.code}>{value}</Text>
            <Text style={qrModal.hint}>Muestra este código en la recepción. Es personal y no debe compartirse.</Text>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const qrModal = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "rgba(0,0,0,0.7)", padding: space[4] },
  card: { width: "100%", maxWidth: 400, backgroundColor: color.surface, borderRadius: radius.lg, padding: space[4], gap: space[3], borderWidth: 1, borderColor: color.border },
  title: { color: color["text-primary"], fontFamily: fontFamily.heading, fontSize: 22, textAlign: "center" },
  hint: { color: color["text-secondary"], fontFamily: fontFamily.body, fontSize: 14, lineHeight: 20, textAlign: "center" },
  code: { color: color["text-primary"], fontFamily: fontFamily.bodyMedium, fontSize: 12, letterSpacing: 1, textAlign: "center", flexShrink: 1 },
});

/* ---------- Avatar ---------- */
export function Avatar({ uri, text, size = 72 }: { uri?: string | null; text: string; size?: number }) {
  return uri ? (
    <Image source={{ uri }} accessibilityLabel="Tu foto de perfil" style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color["surface-raised"] }} />
  ) : (
    <View accessibilityLabel="Sin foto de perfil" style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color["surface-raised"], alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: color.primary, fontFamily: fontFamily.heading, fontSize: size / 3 }}>{text}</Text>
    </View>
  );
}

/* ---------- ModalDialog ---------- */
/** Diálogo como hoja inferior: sube desde abajo, con asa, esquinas superiores redondeadas y respeto al teclado y a la zona segura. */
export function ModalDialog({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable style={dialogStyle.backdrop} onPress={onClose} accessibilityLabel="Cerrar al tocar fuera" accessibilityRole="button" accessible={false}>
          <Pressable style={dialogStyle.card} onPress={(e) => e.stopPropagation()}>
            <View style={dialogStyle.handle} importantForAccessibility="no-hide-descendants" />
            <View style={dialogStyle.head}>
              <Heading level={2} style={{ flex: 1 }}>{title}</Heading>
              <Button variant="ghost" size="sm" icon="x" onPress={onClose} accessibilityLabel="Cerrar modal" />
            </View>
            {children}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const dialogStyle = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", alignItems: "center", backgroundColor: "rgba(0,0,0,0.7)" },
  card: { width: "100%", maxWidth: 560, maxHeight: "92%", backgroundColor: color.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: space[4], paddingTop: space[2], paddingBottom: space[5], gap: space[3], borderWidth: 1, borderBottomWidth: 0, borderColor: color.border },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: color.border, marginBottom: space[1] },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] },
});

export * from "./SegmentedNav";
