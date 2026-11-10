import { useState } from "react";
import { View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { Alert, Badge, Button, Card, Chip, Empty, Field, Heading, Input, Loading, Muted, ProgressBar, StatCard } from "../ui";
import { Screen } from "../ui/Screen";
import { useSession } from "../session";
import { useAction, useLoad } from "../lib/useLoad";
import { dateFmt } from "../lib/format";
import { EQUIPMENT, GOALS, JOINTS, LEVELS, MUSCLE, ROLE } from "../lib/labels";
import { color, space } from "../theme/tokens";
import { Pressable, Text } from "react-native";
import { fontFamily } from "../theme/typography";
import type { PlanSession, SportProfile, SportProfileInput, WorkoutLog, WorkoutPlan } from "../api";
import { WorkoutRunner } from "./WorkoutRunner";

export const MEDICAL_NOTICE = "Las rutinas son orientativas y no sustituyen a un profesional sanitario. TranIA no realiza diagnósticos.";

/** Convierte el formulario (texto) en el cuerpo del PUT. Devuelve un error si algo no es válido. */
export function buildProfileInput(f: {
  goal: string; experience_level: string; days_per_week: string; session_minutes: string; equipment: string[]; limitations: string[];
  limitations_note: string; height_cm: string; weight_kg: string; sports_history: string; consent: boolean;
}): { ok: true; body: SportProfileInput } | { ok: false; error: string } {
  const days = Number(f.days_per_week), mins = Number(f.session_minutes);
  if (!f.consent) return { ok: false, error: "Debes dar tu consentimiento para tratar tus datos de salud." };
  if (!Number.isInteger(days) || days < 1 || days > 7) return { ok: false, error: "Los días por semana deben estar entre 1 y 7." };
  if (!Number.isInteger(mins) || mins < 15 || mins > 240) return { ok: false, error: "Los minutos por sesión deben estar entre 15 y 240." };
  const num = (v: string) => (v.trim() ? Number(v.replace(",", ".")) : null);
  const h = num(f.height_cm), w = num(f.weight_kg);
  if ((h !== null && (Number.isNaN(h) || h < 80 || h > 250)) || (w !== null && (Number.isNaN(w) || w < 25 || w > 400))) return { ok: false, error: "Revisa la altura (80–250 cm) y el peso (25–400 kg)." };
  return { ok: true, body: {
    goal: f.goal, experience_level: f.experience_level, days_per_week: days, session_minutes: mins, equipment: f.equipment, limitations: f.limitations,
    limitations_note: f.limitations_note.trim() || null, height_cm: h, weight_kg: w, sports_history: f.sports_history.trim() || null, health_data_consent: true,
  } };
}

function Chips({ options, value, onToggle, radio }: { options: Record<string, string>; value: string[]; onToggle: (k: string) => void; radio?: boolean }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>{Object.entries(options).map(([k, v]) => <Chip key={k} label={v} radio={radio} selected={value.includes(k)} onPress={() => onToggle(k)} />)}</View>;
}

function ProfileForm({ profile, onSaved, onCancel }: { profile: SportProfile | null; onSaved: () => void; onCancel?: () => void }) {
  const { api } = useSession();
  const [f, setF] = useState({
    goal: profile?.goal ?? "hypertrophy", experience_level: profile?.experience_level ?? "beginner",
    days_per_week: String(profile?.days_per_week ?? 3), session_minutes: String(profile?.session_minutes ?? 60),
    equipment: profile?.equipment ?? Object.keys(EQUIPMENT), limitations: profile?.limitations ?? [],
    limitations_note: profile?.limitations_note ?? "", height_cm: profile?.height_cm?.toString() ?? "", weight_kg: profile?.weight_kg?.toString() ?? "",
    sports_history: profile?.sports_history ?? "", consent: Boolean(profile),
  });
  const [localErr, setLocalErr] = useState<string | null>(null);
  const act = useAction();
  const toggle = (key: "equipment" | "limitations", v: string) => setF((p) => ({ ...p, [key]: p[key].includes(v) ? p[key].filter((x) => x !== v) : [...p[key], v] }));
  const submit = async () => {
    const r = buildProfileInput(f);
    if (!r.ok) { setLocalErr(r.error); return; }
    setLocalErr(null);
    if (await act.run(() => api.saveSportProfile(r.body))) onSaved();
  };
  return (
    <View style={{ gap: space[4] }}>
      <Field label="Objetivo"><Chips radio options={GOALS} value={[f.goal]} onToggle={(k) => setF({ ...f, goal: k })} /></Field>
      <Field label="Experiencia"><Chips radio options={LEVELS} value={[f.experience_level]} onToggle={(k) => setF({ ...f, experience_level: k })} /></Field>
      <Input label="Días por semana (1–7)" keyboardType="number-pad" value={f.days_per_week} onChangeText={(v) => setF({ ...f, days_per_week: v })} />
      <Input label="Minutos por sesión (15–240)" keyboardType="number-pad" value={f.session_minutes} onChangeText={(v) => setF({ ...f, session_minutes: v })} />
      <Input label="Altura (cm, opcional)" keyboardType="decimal-pad" value={f.height_cm} onChangeText={(v) => setF({ ...f, height_cm: v })} />
      <Input label="Peso (kg, opcional)" keyboardType="decimal-pad" value={f.weight_kg} onChangeText={(v) => setF({ ...f, weight_kg: v })} />
      <Field label="Material disponible"><Chips options={EQUIPMENT} value={f.equipment} onToggle={(k) => toggle("equipment", k)} /></Field>
      <Field label="Zonas con molestias o limitaciones (se evitarán ejercicios que las carguen)"><Chips options={JOINTS} value={f.limitations} onToggle={(k) => toggle("limitations", k)} /></Field>
      <Input label="Notas sobre limitaciones" value={f.limitations_note} onChangeText={(v) => setF({ ...f, limitations_note: v })} />
      <Input label="Historial deportivo" multiline value={f.sports_history} onChangeText={(v) => setF({ ...f, sports_history: v })} />
      <Pressable
        accessibilityRole="checkbox" accessibilityState={{ checked: f.consent }} onPress={() => setF({ ...f, consent: !f.consent })}
        style={{ flexDirection: "row", gap: space[3], minHeight: 44, alignItems: "center" }}
      >
        <View style={{ width: 28, height: 28, borderRadius: 8, borderWidth: 2, borderColor: f.consent ? color.primary : color.border, backgroundColor: f.consent ? color.primary : "transparent", alignItems: "center", justifyContent: "center" }}>
          {f.consent ? <Text style={{ color: color["primary-contrast"], fontFamily: fontFamily.bodyBold }}>✓</Text> : null}
        </View>
        <Text style={{ flex: 1, color: color["text-primary"], fontFamily: fontFamily.body, fontSize: 14, lineHeight: 20 }}>
          Consiento el tratamiento de mis datos de salud (peso, altura, limitaciones) para personalizar mi entrenamiento.
        </Text>
      </Pressable>
      <Alert tone="info">{MEDICAL_NOTICE}</Alert>
      {(localErr ?? act.error) ? <Alert tone="danger">{localErr ?? act.error ?? ""}</Alert> : null}
      <Button size="lg" busy={act.busy} onPress={() => void submit()}>Guardar perfil</Button>
      {onCancel ? <Button variant="ghost" onPress={onCancel}>Cancelar</Button> : null}
    </View>
  );
}

const range = (a: number, b: number) => (a === b ? String(a) : `${a}–${b}`);

function SessionCard({ s, onStart }: { s: PlanSession; onStart?: () => void }) {
  return (
    <Card title={`Día ${s.day_index} · ${s.name}`} action={<Muted>{s.est_minutes} min</Muted>}>
      {s.exercises.map((e, i) => (
        <View key={`${e.exercise_name}-${i}`} style={{ gap: 2 }} accessible accessibilityLabel={`${e.exercise_name}, ${e.sets} series de ${range(e.reps_min, e.reps_max)} repeticiones, descanso ${e.rest_seconds} segundos, RIR ${e.rir_target}`}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[2], alignItems: "center" }}>
            <Text style={{ flex: 1, color: color["text-primary"], fontFamily: fontFamily.bodyBold, fontSize: 15 }}>{e.exercise_name}</Text>
            <Badge tone={e.role === "main" ? "primary" : e.role === "secondary" ? "info" : "neutral"}>{ROLE[e.role] ?? e.role}</Badge>
          </View>
          <Muted><Text style={{ color: color["text-primary"], fontFamily: fontFamily.heading }}>{e.sets} × {range(e.reps_min, e.reps_max)}</Text> · descanso {e.rest_seconds}s · RIR {e.rir_target}</Muted>
        </View>
      ))}
      {onStart ? (
        <Button size="md" icon="play" onPress={onStart} style={{ marginTop: space[2] }}>
          Comenzar sesión
        </Button>
      ) : null}
    </Card>
  );
}

export function PlanView({ plan, onStartSession }: { plan: WorkoutPlan; onStartSession?: (s: PlanSession) => void }) {
  const nav = useNavigation<any>();
  return (
    <View style={{ gap: space[4] }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[3], alignItems: "center" }}>
        <View style={{ flex: 1 }}><Heading level={2}>{plan.name}</Heading><Muted>Generada el {dateFmt(plan.created_at)}</Muted></View>
        <Badge tone={plan.status === "active" ? "success" : "neutral"}>{plan.status === "active" ? "Activa" : "Archivada"}</Badge>
      </View>
      <Button
        size="sm"
        variant="secondary"
        icon="cpu"
        onPress={() => nav.navigate("Coach")}
      >
        Consultar con TranIA Coach
      </Button>
      {plan.sessions.map((s) => (
        <SessionCard
          key={s.day_index}
          s={s}
          onStart={onStartSession ? () => onStartSession(s) : undefined}
        />
      ))}
      <Card title="Series semanales por músculo">
        {Object.entries(plan.weekly_sets).map(([m, v]) => (
          <View key={m} style={{ gap: 6 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={{ color: color["text-primary"], fontFamily: fontFamily.body }}>{MUSCLE[m] ?? m}</Text><Text style={{ color: color["text-primary"], fontFamily: fontFamily.heading }}>{v}</Text></View>
            <ProgressBar tone="info" label={`Series de ${MUSCLE[m] ?? m}`} value={v} max={20} />
          </View>
        ))}
      </Card>
      <Card title="¿Por qué esta rutina?">
        {plan.rationale.length === 0 ? <Muted>Sin explicación disponible.</Muted> : plan.rationale.map((d, i) => (
          <View key={i} style={{ flexDirection: "row", gap: space[2] }}><Text style={{ color: color.primary }}>•</Text><Text style={{ flex: 1, color: color["text-primary"], fontFamily: fontFamily.body, lineHeight: 21 }}>{d.message}</Text></View>
        ))}
      </Card>
      {plan.warnings.map((w, i) => <Alert key={i} tone={i === plan.warnings.length - 1 ? "info" : "warning"}>{w}</Alert>)}
    </View>
  );
}

export function TrainScreen() {
  const { api } = useSession();
  const profile = useLoad(() => api.sportProfile(), [api]);
  const plans = useLoad(() => api.workoutPlans(), [api]);
  const currentWorkout = useLoad(() => api.currentWorkout(), [api]);
  const activeId = plans.data?.find((p) => p.status === "active")?.id;
  const full = useLoad(async () => (activeId ? api.workoutPlan(activeId) : null), [api, activeId]);
  const [editing, setEditing] = useState(false);
  const [activeWorkoutId, setActiveWorkoutId] = useState<string | null>(null);
  const act = useAction();
  const generate = async () => { if (await act.run(() => api.generatePlan())) { await plans.reload(); await full.reload(); } };
  const noProfile = !profile.loading && !profile.error && profile.data === null;
  const p = profile.data;
  const plan = full.data;
  const refresh = () => { void profile.reload(); void plans.reload(); void full.reload(); void currentWorkout.reload(); };

  const startSession = async (s: PlanSession) => {
    let created: WorkoutLog | null = null;
    const ok = await act.run(async () => {
      created = await api.startWorkout(s.id);
    });
    if (ok && created) {
      await currentWorkout.reload();
      setActiveWorkoutId((created as WorkoutLog).id);
    }
  };

  return (
    <Screen
      title={activeWorkoutId ? "Entrenando" : "Entrenar"}
      subtitle={activeWorkoutId ? "Sesión en curso" : "Tu plan personalizado"}
      onRefresh={refresh}
      refreshing={plans.loading && !!plans.data}
    >
      {activeWorkoutId ? (
        <WorkoutRunner
          workoutId={activeWorkoutId}
          onFinished={() => {
            setActiveWorkoutId(null);
            void currentWorkout.reload();
            void plans.reload();
          }}
          onExit={() => {
            setActiveWorkoutId(null);
            void currentWorkout.reload();
          }}
        />
      ) : profile.loading && !profile.data && !profile.error ? (
        <Loading />
      ) : profile.error ? (
        <Alert tone="danger">{profile.error}</Alert>
      ) : editing || noProfile ? (
        <Card title={noProfile ? "Cuéntanos sobre ti" : "Editar perfil"}>
          <ProfileForm
            profile={p}
            onSaved={() => {
              setEditing(false);
              void profile.reload();
            }}
            onCancel={editing ? () => setEditing(false) : undefined}
          />
        </Card>
      ) : p ? (
        <>
          {currentWorkout.data ? (
            <Card title="Sesión en curso" style={{ borderColor: color.primary, borderWidth: 1 }}>
              <View style={{ gap: space[2] }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={{ color: color["text-primary"], fontFamily: fontFamily.bodyBold, fontSize: 16 }}>
                    {currentWorkout.data.session_name}
                  </Text>
                  <Badge tone="primary">En progreso</Badge>
                </View>
                <Muted>Tienes una sesión abierta. Continúa registrando tus series.</Muted>
                <Button
                  size="md"
                  icon="play"
                  onPress={() => setActiveWorkoutId(currentWorkout.data!.id)}
                >
                  Continuar entrenamiento
                </Button>
              </View>
            </Card>
          ) : null}

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[3] }}>
            <StatCard tone="accent" label="Objetivo" value={GOALS[p.goal] ?? p.goal} />
            <StatCard label="Experiencia" value={LEVELS[p.experience_level] ?? p.experience_level} />
            <StatCard tone="info" label="Disponibilidad" value={`${p.days_per_week} d`} hint={`${p.session_minutes} min por sesión`} />
            <StatCard label="Limitaciones" value={p.limitations.length || "—"} hint={p.limitations.map((l) => JOINTS[l] ?? l).join(", ") || undefined} />
          </View>
          <Button icon="activity" busy={act.busy} onPress={() => void generate()}>{plan ? "Regenerar mi rutina" : "Generar mi rutina"}</Button>
          <Button variant="secondary" icon="edit-2" onPress={() => setEditing(true)}>Editar perfil</Button>
          {plan ? <Muted>La rutina activa actual se archivará al regenerar.</Muted> : null}
          {act.error ? <Alert tone="danger">{act.error}</Alert> : null}
          {plans.error ? <Alert tone="danger">{plans.error}</Alert> : null}
          {full.loading && !plan && activeId ? <Loading /> : plan ? (
            <PlanView plan={plan} onStartSession={startSession} />
          ) : (
            <Card><Empty icon="clipboard">Aún no tienes rutina. Genera la primera con el botón de arriba.</Empty></Card>
          )}
          <Alert tone="info">{MEDICAL_NOTICE}</Alert>
        </>
      ) : null}
    </Screen>
  );
}
