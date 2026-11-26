import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Alert, Button, Card, Icon, Input, Muted } from "../ui";
import { LEGAL_LINKS } from "../lib/legal";
import { openLegal } from "../lib/openLegal";
import { useSession } from "../session";
import { useAction } from "../lib/useLoad";
import { color, space } from "../theme/tokens";
import { fontFamily } from "../theme/typography";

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
      <ScrollView contentContainerStyle={s.c} keyboardShouldPersistTaps="handled">
        <View style={{ gap: 4 }}>
          <Text style={s.brand} accessibilityRole="header" accessibilityLabel="TranIA">Tran<Text style={{ color: color.primary }}>IA</Text></Text>
          <Muted>PERFORMANCE TECH · Área de socios</Muted>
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
          <Input label="Contraseña" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete={creating ? "new-password" : "password"} textContentType={creating ? "newPassword" : "password"} hint={creating ? "Mínimo 12 caracteres" : undefined} returnKeyType="go" onSubmitEditing={submit} />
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
  brand: { color: color["text-primary"], fontFamily: fontFamily.display, fontSize: 44 },
  consent: { flexDirection: "row", gap: space[3], alignItems: "flex-start", minHeight: 44 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: color["text-secondary"], alignItems: "center", justifyContent: "center", marginTop: 2 },
  boxOn: { backgroundColor: color.primary, borderColor: color.primary },
  consentText: { flex: 1, color: color["text-secondary"], fontFamily: fontFamily.body, fontSize: 13, lineHeight: 19 },
  link: { color: color.secondary, textDecorationLine: "underline", fontFamily: fontFamily.body, fontSize: 13 },
  legal: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: space[3] },
});
