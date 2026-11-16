import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { Alert, Button, Card, Input, Muted } from "../ui";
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
  const act = useAction();
  const valid = email.trim().length > 3 && password.length > 0 && (!creating || (first.trim().length > 0 && last.trim().length > 0 && password.length >= 12));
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
          {act.error ? <Alert tone="danger">{act.error}</Alert> : null}
          <Button size="lg" busy={act.busy} disabled={!valid} onPress={submit}>{creating ? "Crear cuenta" : "Entrar"}</Button>
          <Button variant="ghost" onPress={() => { setCreating(!creating); act.clear(); }}>
            {creating ? "Ya tengo cuenta" : "Crear una cuenta nueva"}
          </Button>
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
const s = StyleSheet.create({
  c: { flexGrow: 1, justifyContent: "center", padding: space[4], gap: space[5] },
  brand: { color: color["text-primary"], fontFamily: fontFamily.heading, fontSize: 44 },
});
