import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Alert, Button, Card, Icon, Input, Muted, PasswordInput } from "../ui";
import { LEGAL_LINKS } from "../lib/legal";
import { openLegal } from "../lib/openLegal";
import { useSession } from "../session";
import { useAction } from "../lib/useLoad";
import { color, radius, space } from "../theme/tokens";
import { alpha, fontFamily } from "../theme/typography";

export function LoginScreen({ notice }: { notice?: string }) {
  const { login, register } = useSession();
  const [creating, setCreating] = useState(false);
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [accepted, setAccepted] = useState(false);
  const act = useAction();
  const valid = email.trim().length > 3 && password.length > 0 && (!creating || (first.trim().length > 0 && last.trim().length > 0 && password.length >= 12 && accepted));
  const submit = () => {
    if (!valid) return;
    void act.run(() => (creating ? register({ email, password, first_name: first, last_name: last }) : login(email, password)));
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.background }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View pointerEvents="none" style={s.glowA} />
      <View pointerEvents="none" style={s.glowB} />
      <ScrollView contentContainerStyle={s.c} keyboardShouldPersistTaps="handled">
        <View style={{ gap: space[3] }}>
          <View style={s.mark}><Icon name="zap" size={26} tint={color["primary-contrast"]} /></View>
          <View style={{ gap: 4 }}>
            <Text style={s.brand} accessibilityRole="header" accessibilityLabel="TranIA">Tran<Text style={{ color: color.primary }}>IA</Text></Text>
            <Muted>PERFORMANCE TECH · Área de socios</Muted>
          </View>
          <View style={s.perks}>
            {([["activity", "Rutinas a tu medida"], ["trending-up", "Tu progreso"], ["heart", "Recuperación"]] as const).map(([icon, text]) => (
              <View key={text} style={s.perk}><Icon name={icon} size={14} tint={color.primary} /><Text style={s.perkText}>{text}</Text></View>
            ))}
          </View>
        </View>
        <Card title={creating ? "Crea tu cuenta" : "Inicia sesión"}>
          {notice ? <Alert tone="warning">{notice}</Alert> : null}
          {creating ? (
            <>
              <Muted>Entrena por tu cuenta, sin necesidad de gimnasio: rutinas, progreso y recuperación.</Muted>
              <Input label="Nombre" value={first} onChangeText={setFirst} autoComplete="given-name" textContentType="givenName" returnKeyType="next" />
              <Input label="Apellidos" value={last} onChangeText={setLast} autoComplete="family-name" textContentType="familyName" returnKeyType="next" />
            </>
          ) : null}
          <Input label="Correo electrónico" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" returnKeyType="next" />
          <PasswordInput label="Contraseña" value={password} onChangeText={setPassword} autoComplete={creating ? "new-password" : "password"} textContentType={creating ? "newPassword" : "password"} hint={creating ? "Mínimo 12 caracteres" : undefined} returnKeyType="go" onSubmitEditing={submit} />
          {creating ? (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: accepted }}
              accessibilityLabel="Acepto los términos y condiciones y la política de privacidad"
              onPress={() => setAccepted(!accepted)}
              style={s.consent}
            >
              <View style={[s.box, accepted && s.boxOn]}>{accepted ? <Icon name="check" size={14} tint={color.background} /> : null}</View>
              <Text style={s.consentText}>
                He leído y acepto los <Text style={s.link} onPress={() => void openLegal("/terminos")}>términos y condiciones</Text> y la <Text style={s.link} onPress={() => void openLegal("/privacidad")}>política de privacidad</Text>. Soy mayor de 18 años, o tengo entre 14 y 17 y cuento con la autorización de mis padres o tutores.
              </Text>
            </Pressable>
          ) : null}
          {act.error ? <Alert tone="danger">{act.error}</Alert> : null}
          <Button size="lg" busy={act.busy} disabled={!valid} onPress={submit}>{creating ? "Crear cuenta" : "Entrar"}</Button>
          <Button variant="ghost" onPress={() => { setCreating(!creating); act.clear(); }}>
            {creating ? "Ya tengo cuenta" : "Crear una cuenta nueva"}
          </Button>
        </Card>
        <View style={s.legal}>
          {LEGAL_LINKS.map((l) => (
            <Text key={l.key} style={s.link} accessibilityRole="link" onPress={() => void openLegal(l.path)}>{l.label}</Text>
          ))}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
const s = StyleSheet.create({
  c: { flexGrow: 1, justifyContent: "center", padding: space[4], gap: space[5] },
  brand: { color: color["text-primary"], fontFamily: fontFamily.display, fontSize: 52, lineHeight: 56 },
  mark: { width: 52, height: 52, borderRadius: radius.lg, backgroundColor: color.primary, alignItems: "center", justifyContent: "center" },
  perks: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  perk: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: alpha(color.primary, 0.1), borderWidth: 1, borderColor: alpha(color.primary, 0.3) },
  perkText: { color: color["text-primary"], fontFamily: fontFamily.bodyMedium, fontSize: 12 },
  glowA: { position: "absolute", top: -120, right: -100, width: 320, height: 320, borderRadius: 160, backgroundColor: alpha(color.primary, 0.09) },
  glowB: { position: "absolute", bottom: -140, left: -120, width: 300, height: 300, borderRadius: 150, backgroundColor: alpha(color.secondary, 0.08) },
  consent: { flexDirection: "row", gap: space[3], alignItems: "flex-start", minHeight: 44 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: color["text-secondary"], alignItems: "center", justifyContent: "center", marginTop: 2 },
  boxOn: { backgroundColor: color.primary, borderColor: color.primary },
  consentText: { flex: 1, color: color["text-secondary"], fontFamily: fontFamily.body, fontSize: 13, lineHeight: 19 },
  link: { color: color.secondary, textDecorationLine: "underline", fontFamily: fontFamily.body, fontSize: 13 },
  legal: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: space[3] },
});
