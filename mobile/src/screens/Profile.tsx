import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import * as ImagePicker from "expo-image-picker";
import {
  Alert,
  Avatar,
  Button,
  Card,
  Heading,
  Icon,
  Loading,
  Muted,
  SegmentedNav,
  type IconName,
  StatCard,
  type SegmentItem,
} from "../ui";
import { Screen } from "../ui/Screen";
import { useSession, useUser } from "../session";
import { useAction, useLoad } from "../lib/useLoad";
import { dateFmt, initials } from "../lib/format";
import { GOALS, JOINTS, LEVELS, label } from "../lib/labels";
import { PrivacyCard } from "./PrivacyCard";
import { useBrand } from "../brand";
import { color, radius, space } from "../theme/tokens";
import { alpha } from "../theme/typography";
import { SubscriptionsView } from "./Subscriptions";
import { HealthSyncCard } from "./HealthSync";

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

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

type ProfileSubTab = "account" | "subscription" | "sport";

const PROFILE_TABS: SegmentItem<ProfileSubTab>[] = [
  { key: "account", label: "Mi cuenta", icon: "user" },
  { key: "subscription", label: "Membresía y Pagos", icon: "credit-card" },
  { key: "sport", label: "Perfil deportivo", icon: "target" },
];

export function ProfileScreen() {
  const { state, api, logout, refreshUser } = useSession();
  const user = state.status === "in" ? state.user : null;
  const { colors } = useBrand();
  const [subTab, setSubTab] = useState<ProfileSubTab>("account");
  const nav = useNavigation<any>();
  let routeTab: string | undefined;
  try {
    routeTab = useRoute<any>().params?.tab;
  } catch {
    /* fuera de un navegador (tests) */
  }
  useEffect(() => {
    if (routeTab === "account" || routeTab === "subscription" || routeTab === "sport") {
      setSubTab(routeTab);
      try { nav.setParams({ tab: undefined }); } catch { /* sin navegador */ }
    }
  }, [nav, routeTab]);

  const member = useLoad(() => api.member(), [api]);
  const photo = useLoad(() => api.photo(), [api]);
  const sportProfile = useLoad(() => api.sportProfile(), [api]);

  const up = useAction();
  const [picked, setPicked] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => { setPicked(null); }, [photo.data]);

  if (!user) {
    return (
      <Screen title="Perfil" subtitle="Tu cuenta y configuración">
        <Loading />
      </Screen>
    );
  }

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
      void photo.reload();
      void refreshUser().catch(() => {});
    }
  };

  const m = member.data;
  const sp = sportProfile.data;

  const reloadAll = () => {
    void member.reload();
    void photo.reload();
    void sportProfile.reload();
  };

  return (
    <Screen
      title="Perfil"
      subtitle="Tu cuenta y configuración"
      onRefresh={reloadAll}
      refreshing={member.loading && !!member.data}
    >
      <SegmentedNav items={user.account_type === "personal" ? PROFILE_TABS.filter((t) => t.key !== "subscription") : PROFILE_TABS} activeKey={subTab} onChange={setSubTab} ariaLabel="Subsecciones de perfil" />

      {/* 1. MI CUENTA Y DATOS PERSONALES */}
      {subTab === "account" && (
        <View style={{ gap: space[4] }}>
          <Card variant="hero">
            <View style={{ alignItems: "center", gap: space[3] }}>
              <Pressable onPress={() => void choose()} accessibilityRole="imagebutton" accessibilityLabel="Cambiar foto de perfil desde la foto" disabled={up.busy}>
                <View style={{ padding: 3, borderRadius: 999, borderWidth: 2, borderColor: colors.primary }}>
                  <Avatar uri={picked ?? photo.data} text={initials(user.first_name, user.last_name)} size={96} />
                </View>
                <View style={{ position: "absolute", right: 0, bottom: 2, width: 32, height: 32, borderRadius: 16, backgroundColor: colors.button, borderWidth: 2, borderColor: colors.background, alignItems: "center", justifyContent: "center" }}>
                  <Icon name="camera" size={15} tint={colors.buttonText} />
                </View>
              </Pressable>
              <View style={{ alignItems: "center", gap: 2 }}>
                <Heading level={2}>{user.first_name} {user.last_name}</Heading>
                <Muted>{user.email}</Muted>
              </View>
            </View>
            <Button variant="secondary" icon="camera" busy={up.busy} onPress={() => void choose()}>
              {photo.data || picked ? "Cambiar foto de perfil" : "Añadir foto"}
            </Button>
            {msg ? <Alert tone={msg === "Foto actualizada." ? "success" : "warning"}>{msg}</Alert> : null}
            {up.error ? <Alert tone="danger">{up.error}</Alert> : null}
            {photo.error ? <Alert tone="warning">No se pudo cargar tu foto.</Alert> : null}
          </Card>

          <Card title={user.account_type === "personal" ? "Datos personales" : "Datos personales y membresía"}>
            {member.error ? <Alert tone="danger">{member.error}</Alert> : null}
            <Row icon="check-circle" k="Estado" v={m ? (m.status === "active" ? "Activo" : m.status) : "—"} highlightColor={colors.text} />
            <Row icon="calendar" k="Socio desde" v={m ? dateFmt(m.joined_at) : "—"} highlightColor={colors.text} />
            <Row icon="phone" k="Teléfono" v={m?.phone ?? "No indicado"} highlightColor={colors.text} />
            <Row icon="users" k="Rol en la plataforma" v={user.account_type === "personal" ? "Entrenamiento personal" : "Socio"} highlightColor={colors.text} />
          </Card>

          <PrivacyCard />

          <Button variant="danger" size="lg" icon="log-out" onPress={() => void logout()}>
            Cerrar sesión
          </Button>
        </View>
      )}

      {/* 2. MEMBRESÍA Y PAGOS (Suscripciones integradas) */}
      {subTab === "subscription" && <SubscriptionsView />}

      {/* 3. PERFIL DEPORTIVO */}
      {subTab === "sport" && (
        <View style={{ gap: space[4] }}>
          {sp ? (
            <>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[3] }}>
                <StatCard tone="accent" label="Objetivo" value={GOALS[sp.goal] ?? sp.goal} />
                <StatCard label="Nivel" value={LEVELS[sp.experience_level] ?? sp.experience_level} />
                <StatCard tone="info" label="Frecuencia" value={`${sp.days_per_week} días/sem`} hint={`${sp.session_minutes} min/sesión`} />
                <StatCard label="Molestias" value={sp.limitations.length || "Ninguna"} hint={sp.limitations.map((l) => label(JOINTS, l)).join(", ") || undefined} />
              </View>

              <Card title="Historial deportivo y salud">
                <Row k="Altura" v={sp.height_cm ? `${sp.height_cm} cm` : "No indicada"} highlightColor={colors.text} />
                <Row k="Peso inicial" v={sp.weight_kg ? `${sp.weight_kg} kg` : "No indicado"} highlightColor={colors.text} />
                <Row k="Historial" v={sp.sports_history ?? "Sin historial registrado"} highlightColor={colors.text} />
                {sp.limitations_note ? (
                  <Row k="Notas" v={sp.limitations_note} highlightColor={colors.text} />
                ) : null}
              </Card>
            </>
          ) : (
            <Card title="Sin perfil deportivo">
              <Muted>
                Completa tu perfil en la sección Entrenar para que TranIA calcule tu rutina personalizada.
              </Muted>
            </Card>
          )}
          {sp && <HealthSyncCard />}
        </View>
      )}
    </Screen>
  );
}

const Row = ({ k, v, highlightColor, icon }: { k: string; v: string; highlightColor?: string; icon?: IconName }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 40 }} accessible accessibilityLabel={`${k}: ${v}`}>
    {icon ? (
      <View style={{ width: 32, height: 32, borderRadius: radius.md, backgroundColor: color["surface-raised"], alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={16} />
      </View>
    ) : null}
    <Muted style={{ flex: 1 }}>{k}</Muted>
    <Muted style={{ color: highlightColor ?? color["text-primary"], flexShrink: 1, textAlign: "right" }}>{v}</Muted>
  </View>
);
