import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { Alert, Button, Card, Input, Muted } from "../ui";
import { useSession } from "../session";
import { useAction } from "../lib/useLoad";
import { color, space } from "../theme/tokens";
import { fontFamily } from "../theme/typography";

export function LoginScreen({ notice }: { notice?: string }) {
  const { login } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const act = useAction();
  const valid = email.trim().length > 3 && password.length > 0;
  const submit = () => { if (valid) void act.run(() => login(email, password)); };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.background }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={s.c} keyboardShouldPersistTaps="handled">
        <View style={{ gap: 4 }}>
          <Text style={s.brand} accessibilityRole="header" accessibilityLabel="TranIA">Tran<Text style={{ color: color.primary }}>IA</Text></Text>
          <Muted>PERFORMANCE TECH · Área de socios</Muted>
        </View>
        <Card title="Inicia sesión">
          {notice ? <Alert tone="warning">{notice}</Alert> : null}
          <Input label="Correo electrónico" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" returnKeyType="next" />
          <Input label="Contraseña" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="password" textContentType="password" returnKeyType="go" onSubmitEditing={submit} />
          {act.error ? <Alert tone="danger">{act.error}</Alert> : null}
          <Button size="lg" busy={act.busy} disabled={!valid} onPress={submit}>Entrar</Button>
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
const s = StyleSheet.create({
  c: { flexGrow: 1, justifyContent: "center", padding: space[4], gap: space[5] },
  brand: { color: color["text-primary"], fontFamily: fontFamily.heading, fontSize: 44 },
});
