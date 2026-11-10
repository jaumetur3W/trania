import { useEffect, useState } from "react";
import { View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Alert, Avatar, Button, Card, Heading, Muted } from "../ui";
import { Screen } from "../ui/Screen";
import { useSession, useUser } from "../session";
import { useAction, useLoad } from "../lib/useLoad";
import { dateFmt, initials } from "../lib/format";
import { color, space } from "../theme/tokens";

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

/** Valida una foto elegida (tipo y tamaño) antes de subirla. Devuelve el mensaje de error o null. */
export function validatePhoto(a: { mimeType?: string | null; fileSize?: number | null; uri: string }): string | null {
  const type = a.mimeType ?? guessMime(a.uri);
  if (!ALLOWED.includes(type)) return "Formato no admitido. Usa JPEG, PNG o WebP.";
  if (a.fileSize != null && a.fileSize > MAX_PHOTO_BYTES) return "La foto supera los 2 MB. Elige una más ligera.";
  return null;
}
export function guessMime(uri: string): string {
  const ext = uri.split("?")[0]?.split(".").pop()?.toLowerCase();
  return ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : "application/octet-stream";
}

export function ProfileScreen() {
  const { api, logout, refreshUser } = useSession();
  const user = useUser();
  const member = useLoad(() => api.member(), [api]);
  const photo = useLoad(() => api.photo(), [api]);
  const up = useAction();
  const [picked, setPicked] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { setPicked(null); }, [photo.data]);

  const choose = async () => {
    setMsg(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { setMsg("Sin permiso para acceder a tus fotos."); return; }
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    const bad = validatePhoto(a);
    if (bad) { setMsg(bad); return; }
    const type = a.mimeType ?? guessMime(a.uri);
    const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
    if (await up.run(() => api.uploadPhoto({ uri: a.uri, name: `foto.${ext}`, type }))) {
      setPicked(a.uri);
      setMsg("Foto actualizada.");
      void photo.reload(); void refreshUser().catch(() => {});
    }
  };

  const m = member.data;
  return (
    <Screen title="Perfil" subtitle="Tus datos de socio" onRefresh={() => { void member.reload(); void photo.reload(); }} refreshing={member.loading && !!member.data}>
      <Card>
        <View style={{ alignItems: "center", gap: space[3] }}>
          <Avatar uri={picked ?? photo.data} text={initials(user.first_name, user.last_name)} size={96} />
          <Heading level={2}>{user.first_name} {user.last_name}</Heading>
          <Muted>{user.email}</Muted>
        </View>
        <Button variant="secondary" icon="camera" busy={up.busy} onPress={() => void choose()}>{photo.data || picked ? "Cambiar foto" : "Añadir foto"}</Button>
        {msg ? <Alert tone={msg === "Foto actualizada." ? "success" : "warning"}>{msg}</Alert> : null}
        {up.error ? <Alert tone="danger">{up.error}</Alert> : null}
        {photo.error ? <Alert tone="warning">No se pudo cargar tu foto.</Alert> : null}
      </Card>
      <Card title="Datos del socio">
        {member.error ? <Alert tone="danger">{member.error}</Alert> : null}
        <Row k="Estado" v={m ? (m.status === "active" ? "Activo" : m.status) : "—"} />
        <Row k="Socio desde" v={m ? dateFmt(m.joined_at) : "—"} />
        <Row k="Teléfono" v={m?.phone ?? "No indicado"} />
      </Card>
      <Button variant="danger" size="lg" icon="log-out" onPress={() => void logout()}>Cerrar sesión</Button>
    </Screen>
  );
}
const Row = ({ k, v }: { k: string; v: string }) => (
  <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[3], minHeight: 32 }} accessible accessibilityLabel={`${k}: ${v}`}>
    <Muted>{k}</Muted><Muted style={{ color: color["text-primary"] }}>{v}</Muted>
  </View>
);
