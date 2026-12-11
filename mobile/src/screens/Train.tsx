import { useEffect, useState } from "react";
import { useNavigation, useRoute } from "@react-navigation/native";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  Alert,
  Badge,
  Button,
  Card,
  Chip,
  Empty,
  Field,
  Heading,
  Icon,
  Input,
  Loading,
  ModalDialog,
  Muted,
  ProgressBar,
  SegmentedNav,
  Skeleton,
  type SegmentItem,
} from "../ui";
import { Screen } from "../ui/Screen";
import { useSession } from "../session";
import { useAction, useLoad } from "../lib/useLoad";
import { dateFmt } from "../lib/format";
import { WEEKDAYS, doneThisWeek, pickBadge, pickHomeSession, weekdayIndex } from "../lib/schedule";
import { EQUIPMENT, GOALS, JOINTS, LEVELS, MUSCLE_LABEL, PATTERN, ROLE, label } from "../lib/labels";
import { useBrand } from "../brand";
import { color, radius, space } from "../theme/tokens";
import { fontFamily } from "../theme/typography";
import type { ExerciseCatalogItem, PlanSession, SportProfile, SportProfileInput, WorkoutLog, WorkoutPlan } from "../api";
import { WorkoutRunner } from "./WorkoutRunner";
import { ClassesView } from "./Classes";
import { SessionEditorModal } from "./SessionEditor";
import { ExerciseHelp } from "./ExerciseHelp";
import { ExerciseThumb } from "../exercises/ExerciseThumb";
import { ExerciseSteps, ExerciseTile } from "../exercises/ExerciseImage";
import { CardioSection, WarmupSection } from "./SessionExtras";

export const MEDICAL_NOTICE = "Las rutinas son orientativas y no sustituyen a un profesional sanitario. TranIA no realiza diagnósticos.";

type TrainSubTab = "routine" | "classes" | "catalog";

const TRAIN_TABS: SegmentItem<TrainSubTab>[] = [
  { key: "routine", label: "Mis rutinas", icon: "activity" },
  { key: "classes", label: "Clases y actividades", icon: "calendar" },
  { key: "catalog", label: "Catálogo ejercicios", icon: "database" },
];

export function buildProfileInput(f: {
  goal: string;
  experience_level: string;
  days_per_week: string;
  session_minutes: string;
  equipment: string[];
  limitations: string[];
  limitations_note: string;
  height_cm: string;
  weight_kg: string;
  sports_history: string;
  consent: boolean;
}): { ok: true; body: SportProfileInput } | { ok: false; error: string } {
  const days = Number(f.days_per_week), mins = Number(f.session_minutes);
  if (!f.consent) return { ok: false, error: "Debes dar tu consentimiento para tratar tus datos de salud." };
  if (!Number.isInteger(days) || days < 1 || days > 7) return { ok: false, error: "Los días por semana deben estar entre 1 y 7." };
  if (!Number.isInteger(mins) || mins < 15 || mins > 240) return { ok: false, error: "Los minutos por sesión deben estar entre 15 y 240." };
  const num = (v: string) => (v.trim() ? Number(v.replace(",", ".")) : null);
  const h = num(f.height_cm), w = num(f.weight_kg);
  if ((h !== null && (Number.isNaN(h) || h < 80 || h > 250)) || (w !== null && (Number.isNaN(w) || w < 25 || w > 400))) {
    return { ok: false, error: "Revisa la altura (80–250 cm) y el peso (25–400 kg)." };
  }
  return {
    ok: true,
    body: {
      goal: f.goal,
      experience_level: f.experience_level,
      days_per_week: days,
      session_minutes: mins,
      equipment: f.equipment,
      limitations: f.limitations,
      limitations_note: f.limitations_note.trim() || null,
      height_cm: h,
      weight_kg: w,
      sports_history: f.sports_history.trim() || null,
      health_data_consent: true,
    },
  };
}

function Chips({ options, value, onToggle, radio }: { options: Record<string, string>; value: string[]; onToggle: (k: string) => void; radio?: boolean }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
      {Object.entries(options).map(([k, v]) => (
        <Chip key={k} label={v} radio={radio} selected={value.includes(k)} onPress={() => onToggle(k)} />
      ))}
    </View>
  );
}

function ProfileForm({ profile, onSaved, onCancel }: { profile: SportProfile | null; onSaved: () => void; onCancel?: () => void }) {
  const { api } = useSession();
  const { colors } = useBrand();
  const [f, setF] = useState({
    goal: profile?.goal ?? "hypertrophy",
    experience_level: profile?.experience_level ?? "beginner",
    days_per_week: String(profile?.days_per_week ?? 3),
    session_minutes: String(profile?.session_minutes ?? 60),
    equipment: profile?.equipment ?? Object.keys(EQUIPMENT),
    limitations: profile?.limitations ?? [],
    limitations_note: profile?.limitations_note ?? "",
    height_cm: profile?.height_cm?.toString() ?? "",
    weight_kg: profile?.weight_kg?.toString() ?? "",
    sports_history: profile?.sports_history ?? "",
    consent: Boolean(profile),
  });
  const [localErr, setLocalErr] = useState<string | null>(null);
  const act = useAction();
  const toggle = (key: "equipment" | "limitations", v: string) =>
    setF((p) => ({ ...p, [key]: p[key].includes(v) ? p[key].filter((x) => x !== v) : [...p[key], v] }));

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
      <Field label="Zonas con molestias o limitaciones"><Chips options={JOINTS} value={f.limitations} onToggle={(k) => toggle("limitations", k)} /></Field>
      <Input label="Notas sobre limitaciones" hint="TranIA las lee: rodilla, hombro, lumbar, codo, muñeca, cadera, cuello…" maxLength={500} value={f.limitations_note} onChangeText={(v) => setF({ ...f, limitations_note: v })} />
      <Input label="Historial deportivo" multiline value={f.sports_history} onChangeText={(v) => setF({ ...f, sports_history: v })} />
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: f.consent }}
        onPress={() => setF({ ...f, consent: !f.consent })}
        style={{ flexDirection: "row", gap: space[3], minHeight: 44, alignItems: "center" }}
      >
        <View
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            borderWidth: 2,
            borderColor: f.consent ? colors.primary : color.border,
            backgroundColor: f.consent ? colors.primary : "transparent",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {f.consent ? <Text style={{ color: colors.buttonText, fontFamily: fontFamily.bodyBold }}>✓</Text> : null}
        </View>
        <Text style={{ flex: 1, color: colors.text, fontFamily: fontFamily.body, fontSize: 14, lineHeight: 20 }}>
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

/** Músculos principales de una sesión, de más a menos ejercicios («Pecho, Tríceps»). */
function sessionMuscles(s: PlanSession): string {
  const count: Record<string, number> = {};
  s.exercises.forEach((e) => { if (e.primary_muscle) count[e.primary_muscle] = (count[e.primary_muscle] ?? 0) + 1; });
  return Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([m]) => label(MUSCLE_LABEL, m)).join(", ");
}

/** Tira de la semana: un botón por día (L–D) con la sesión que toca, la de hoy resaltada y las ya hechas marcadas. */
export function WeekStrip({ sessions, done, openId, onPick, now = new Date() }: { sessions: PlanSession[]; done: Set<string>; openId: string | null; onPick: (s: PlanSession) => void; now?: Date }) {
  const { colors } = useBrand();
  if (!sessions.some((s) => s.weekday != null)) return null;
  const today = weekdayIndex(now);
  return (
    <View accessibilityLabel="Tu semana de entrenamiento" style={{ flexDirection: "row", gap: 4, padding: space[2], borderRadius: radius.lg, borderWidth: 1, borderColor: color.border, backgroundColor: color.surface }}>
      {WEEKDAYS.map((name, d) => {
        const s = sessions.find((x) => x.weekday === d);
        const isDone = Boolean(s && s.id && (done.has(s.id) || done.has(s.name)));
        const open = Boolean(s && s.id && openId === s.id);
        const text = `${name}${d === today ? " (hoy)" : ""}`;
        const body = (
          <>
            <Text style={{ fontSize: 11, fontFamily: fontFamily.bodyBold, letterSpacing: 0.4, textTransform: "uppercase", color: d === today ? colors.primary : color["text-secondary"] }}>{name.slice(0, 3)}</Text>
            {s ? (
              <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: isDone ? color.success : colors.primary, backgroundColor: isDone ? color.success : "transparent" }}>
                <Icon name={isDone ? "check" : "activity"} size={14} tint={isDone ? colors.buttonText : colors.primary} />
              </View>
            ) : (
              <View style={{ width: 8, height: 8, marginVertical: 10, borderRadius: 4, backgroundColor: d === today ? colors.primary : color.border }} />
            )}
          </>
        );
        const box = { flex: 1, minWidth: 0, alignItems: "center" as const, gap: 6, paddingVertical: 8, borderRadius: radius.md, borderWidth: 1, borderColor: open ? colors.primary : "transparent", backgroundColor: open ? color["surface-raised"] : "transparent" };
        return s ? (
          <Pressable key={d} accessibilityRole="button" accessibilityLabel={`${text}: ${s.name}${isDone ? ", hecha" : ""}`} accessibilityState={{ selected: open }} onPress={() => onPick(s)} style={box}>{body}</Pressable>
        ) : (
          <View key={d} accessible accessibilityLabel={`${text}: descanso`} style={box}>{body}</View>
        );
      })}
    </View>
  );
}

function SessionCard({ s, onStart, onEdit, highlight, goal, open, onToggle, isDone }: { s: PlanSession; onStart?: () => void; onEdit?: () => void; highlight?: string; goal?: string; open: boolean; onToggle: () => void; isDone?: boolean }) {
  const { colors } = useBrand();
  return (
    <Card
      title={`Día ${s.day_index} · ${s.name}`}
      action={
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
          {highlight ? <Badge tone="primary">{highlight}</Badge> : null}
          {isDone ? <Badge tone="success">Hecha</Badge> : null}
          {s.weekday != null ? <Badge tone="info">{WEEKDAYS[s.weekday]}</Badge> : null}
          <Muted>{`${s.est_minutes} min${s.cardio ? ` + ${s.cardio.minutes} cardio` : ""}`}</Muted>
          {onEdit ? <Button variant="ghost" size="sm" icon="edit-2" accessibilityLabel={`Editar ${s.name} (día ${s.day_index})`} onPress={onEdit} /> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={`${open ? "Ocultar" : "Mostrar"} los ejercicios de ${s.name}`} accessibilityState={{ expanded: open }} onPress={onToggle} hitSlop={8} style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center" }}>
            <Icon name={open ? "chevron-up" : "chevron-down"} size={20} />
          </Pressable>
        </View>
      }
    >
      {!open ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Ver los ${s.exercises.length} ejercicios de ${s.name}`} onPress={onToggle} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space[3], padding: space[3], borderRadius: radius.md, borderWidth: 1, borderStyle: "dashed", borderColor: color.border }}>
          <Text style={{ flex: 1, color: colors.text, fontFamily: fontFamily.body, fontSize: 14 }}>{`${s.exercises.length} ejercicios${sessionMuscles(s) ? ` · ${sessionMuscles(s)}` : ""}`}</Text>
          <Muted>Ver</Muted>
        </Pressable>
      ) : null}
      {open ? <WarmupSection items={s.warmup} /> : null}
      {open ? s.exercises.map((e, i) => (
        <View key={`${e.exercise_name}-${i}`} style={{ flexDirection: "row", gap: space[3], alignItems: "flex-start" }}>
          <ExerciseThumb id={e.exercise_id} muscle={e.primary_muscle} width={64} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }} accessible accessibilityLabel={`${e.exercise_name}, ${e.sets} series de ${range(e.reps_min, e.reps_max)} repeticiones`}>
          {/* El nombre puede ocupar dos líneas; la etiqueta de rol queda siempre a la derecha y en la primera */}
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[2], alignItems: "flex-start" }}>
            <Text style={{ flex: 1, minWidth: 0, color: colors.text, fontFamily: fontFamily.bodyBold, fontSize: 15 }}>{e.exercise_name}</Text>
            <View style={{ flexShrink: 0 }}>
              <Badge tone={e.role === "main" ? "primary" : e.role === "secondary" ? "info" : "neutral"}>{ROLE[e.role] ?? e.role}</Badge>
            </View>
          </View>
          <Muted>
            <Text style={{ color: colors.text, fontFamily: fontFamily.heading }}>{e.sets} × {range(e.reps_min, e.reps_max)}</Text> · descanso {e.rest_seconds}s · RIR {e.rir_target}
          </Muted>
          <ExerciseHelp
            collapsible
            name={e.exercise_name}
            topics={["why", "reps", "rir", "rest"]}
            ctx={{ role: e.role, sets: e.sets, reps_min: e.reps_min, reps_max: e.reps_max, rest_seconds: e.rest_seconds, rir_target: e.rir_target, justification: e.justification, goal }}
          />
          </View>
        </View>
      )) : null}
      {open ? <CardioSection cardio={s.cardio} /> : null}
      {onStart ? (
        <Button size="md" icon="play" variant={open ? "primary" : "secondary"} onPress={onStart} style={{ marginTop: space[2] }}>
          Comenzar sesión
        </Button>
      ) : null}
    </Card>
  );
}

/** Genera la rutina; si ya hay una activa, pide confirmación antes de reemplazarla. */
export function RegenerateButton({ hasPlan, busy, onConfirm }: { hasPlan: boolean; busy?: boolean; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button icon="activity" busy={busy} onPress={() => (hasPlan ? setAsking(true) : onConfirm())}>
        {hasPlan ? "Regenerar mi rutina" : "Generar mi rutina"}
      </Button>
      <ModalDialog visible={asking} title="¿Seguro que quieres regenerar tu rutina?" onClose={() => setAsking(false)}>
        <Muted>
          Se reemplazará tu rutina actual por una nueva y la actual quedará archivada. Tus registros de entrenamiento no se borran:
          el historial, las marcas y tus medidas se conservan.
        </Muted>
        <Button onPress={() => { setAsking(false); onConfirm(); }}>Sí, regenerar</Button>
        <Button variant="ghost" onPress={() => setAsking(false)}>Cancelar</Button>
      </ModalDialog>
    </>
  );
}

export function PlanView({ plan, onStartSession, onEditSession, highlight, done }: { plan: WorkoutPlan; onStartSession?: (s: PlanSession) => void; onEditSession?: (s: PlanSession) => void; highlight?: { id?: string; label: string }; done?: Set<string> }) {
  const { colors } = useBrand();
  // Solo una sesión abierta a la vez (la de hoy, o la primera): el resto queda plegado con su resumen
  const [openId, setOpenId] = useState<string | null>(highlight?.id ?? plan.sessions[0]?.id ?? null);

  return (
    <View style={{ gap: space[4] }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[3], alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Heading level={2}>{plan.name}</Heading>
          <Muted>Generada el {dateFmt(plan.created_at)}</Muted>
        </View>
        <Badge tone={plan.status === "active" ? "success" : "neutral"}>{plan.status === "active" ? "Activa" : "Archivada"}</Badge>
      </View>
      <WeekStrip sessions={plan.sessions} done={done ?? new Set()} openId={openId} onPick={(s) => setOpenId(s.id ?? null)} />
      {plan.sessions.map((s) => (
        <SessionCard
          key={s.id ?? s.day_index}
          s={s}
          open={openId === (s.id ?? `d${s.day_index}`)}
          onToggle={() => setOpenId(openId === (s.id ?? `d${s.day_index}`) ? null : (s.id ?? `d${s.day_index}`))}
          isDone={Boolean(done && ((s.id && done.has(s.id)) || done.has(s.name)))}
          onStart={onStartSession ? () => onStartSession(s) : undefined}
          onEdit={onEditSession && plan.status === "active" && s.id ? () => onEditSession(s) : undefined}
          highlight={highlight?.id && highlight.id === s.id ? highlight.label : undefined}
          goal={plan.goal}
        />
      ))}
      <Card title="Series semanales por músculo">
        {Object.entries(plan.weekly_sets).map(([m, v]) => (
          <View key={m} style={{ gap: 6 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ color: colors.text, fontFamily: fontFamily.body }}>{label(MUSCLE_LABEL, m)}</Text>
              <Text style={{ color: colors.text, fontFamily: fontFamily.heading }}>{v}</Text>
            </View>
            <ProgressBar tone="info" label={`Series de ${label(MUSCLE_LABEL, m)}`} value={v} max={20} />
          </View>
        ))}
      </Card>
      <Card title="¿Por qué esta rutina? (decisiones del motor)">
        {plan.rationale.length === 0 ? (
          <Muted>Sin explicación disponible.</Muted>
        ) : (
          plan.rationale.map((d, i) => (
            <View key={i} style={{ flexDirection: "row", gap: space[2] }}>
              <Text style={{ color: colors.primary }}>•</Text>
              <Text style={{ flex: 1, color: colors.text, fontFamily: fontFamily.body, lineHeight: 21 }}>
                {d.message}
              </Text>
            </View>
          ))
        )}
      </Card>
      {plan.warnings.map((w, i) => (
        <Alert key={i} tone={i === plan.warnings.length - 1 ? "info" : "warning"}>{w}</Alert>
      ))}
    </View>
  );
}

function ExerciseCatalogView() {
  const { api } = useSession();
  const { colors } = useBrand();
  const [selectedMuscle, setSelectedMuscle] = useState<string>("");
  const catalog = useLoad(() => api.exercisesCatalog(selectedMuscle || undefined), [api, selectedMuscle]);

  const muscles: Record<string, string> = {
    "": "Todos",
    chest: "Pecho",
    back: "Espalda",
    quads: "Cuádriceps",
    hamstrings: "Isquios",
    glutes: "Glúteos",
    shoulders: "Hombros",
    biceps: "Bíceps",
    triceps: "Tríceps",
    core: "Core",
  };

  return (
    <View style={{ gap: space[3] }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space[4] }} contentContainerStyle={{ gap: space[2], paddingHorizontal: space[4] }}>
        {Object.entries(muscles).map(([k, label]) => (
          <Chip
            key={k}
            label={label}
            selected={selectedMuscle === k}
            onPress={() => setSelectedMuscle(k)}
          />
        ))}
      </ScrollView>

      {catalog.loading && !catalog.data ? (
        <Loading />
      ) : !catalog.data || catalog.data.length === 0 ? (
        <Card><Empty icon="database">No se encontraron ejercicios con el filtro seleccionado.</Empty></Card>
      ) : (
        catalog.data.map((ex) => (
          <Card key={ex.id}>
            <View style={{ flexDirection: "row", gap: space[3], alignItems: "flex-start" }}>
            <ExerciseTile ex={ex} width={84} />
            <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: space[2] }}>
              <Heading level={3} style={{ flex: 1 }}>{ex.name}</Heading>
              <Badge tone="primary">{label(MUSCLE_LABEL, ex.primary_muscle)}</Badge>
            </View>
            <Muted style={{ marginTop: 4 }}>
              Patrón: {label(PATTERN, ex.movement_pattern)} · Material: {ex.equipment.map((eq) => label(EQUIPMENT, eq)).join(", ")}
            </Muted>
            {ex.secondary_muscles.length > 0 && (
              <Muted style={{ fontSize: 12 }}>
                Músculos secundarios: {ex.secondary_muscles.map((sm) => label(MUSCLE_LABEL, sm)).join(", ")}
              </Muted>
            )}
            <ExerciseSteps instructions={ex.instructions} tips={ex.tips} />
            </View>
            </View>
          </Card>
        ))
      )}
    </View>
  );
}

export function TrainScreen() {
  const { api, state } = useSession();
  const personalAccount = state.status === "in" && state.user.account_type === "personal";
  const { colors } = useBrand();
  const [subTab, setSubTab] = useState<TrainSubTab>("routine");

  const profile = useLoad(() => api.sportProfile(), [api]);
  const plans = useLoad(() => api.workoutPlans(), [api]);
  const currentWorkout = useLoad(() => api.currentWorkout(), [api]);
  const activeId = plans.data?.find((p) => p.status === "active")?.id;
  const full = useLoad(async () => (activeId ? api.workoutPlan(activeId) : null), [api, activeId]);
  const [editing, setEditing] = useState(false);
  const [activeWorkoutId, setActiveWorkoutId] = useState<string | null>(null);
  const act = useAction();
  const nav = useNavigation<any>();
  let startFreeParam = false;
  let routeTab: string | undefined;
  try {
    const params = useRoute<any>().params;
    startFreeParam = Boolean(params?.startFree);
    routeTab = params?.tab;
  } catch {
    /* fuera de un navegador (tests): sin parámetros */
  }

  useEffect(() => {
    if (routeTab === "routine" || routeTab === "classes" || routeTab === "catalog") {
      setSubTab(routeTab);
      try { nav.setParams({ tab: undefined }); } catch { /* sin navegador */ }
    }
  }, [nav, routeTab]);

  const generate = async () => {
    if (await act.run(() => api.generatePlan())) {
      await plans.reload();
      await full.reload();
    }
  };
  const noProfile = !profile.loading && !profile.error && profile.data === null;
  const p = profile.data;
  const plan = full.data;
  // Igual que en Inicio: la sesión que toca HOY según los días enlazados (o la siguiente si ya has entrenado), no la primera
  const history = useLoad(() => (plan ? api.workoutHistory(60) : Promise.resolve([])), [api, plan?.id]);
  const pick = plan ? pickHomeSession(plan.sessions, history.data ?? []) : null;
  const pickPending = Boolean(plan) && history.loading && !history.data;
  // El lápiz de una sesión abre el editor: día de la semana, ejercicios, series y repeticiones
  const [editingSession, setEditingSession] = useState<PlanSession | null>(null);

  const refresh = () => {
    void profile.reload();
    void plans.reload();
    void full.reload();
    void currentWorkout.reload();
  };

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

  const reorder = async (ids: string[]) => {
    if (plan && (await act.run(() => api.reorderPlanSessions(plan.id, ids)))) await full.reload();
  };

  /** Entrenamiento libre (ad-hoc): sin rutina ni mesociclo; las series y los PRs se guardan igual. */
  const startFree = async () => {
    let created: WorkoutLog | null = null;
    const ok = await act.run(async () => {
      created = await api.startFreeWorkout();
    });
    if (ok && created) {
      await currentWorkout.reload();
      setActiveWorkoutId((created as WorkoutLog).id);
    }
  };

  useEffect(() => {
    if (!startFreeParam) return;
    try { nav.setParams({ startFree: false }); } catch { /* sin navegador */ }
    void startFree();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startFreeParam]);

  // Con una sesión abierta, el runner ocupa toda la pantalla (cabecera fija con progreso y descanso, y scroll propio)
  if (activeWorkoutId) {
    return (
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
    );
  }

  return (
    <Screen
      title="Entrenar"
      subtitle="Tu actividad deportiva"
      onRefresh={refresh}
      refreshing={plans.loading && !!plans.data}
    >
      {(
        <>
          <SegmentedNav items={personalAccount ? TRAIN_TABS.filter((t) => t.key !== "classes") : TRAIN_TABS} activeKey={subTab} onChange={setSubTab} ariaLabel="Subsecciones de entrenamiento" />

          {subTab === "routine" && (
            <>
              <Button size="md" icon="play-circle" variant="secondary" busy={act.busy} onPress={() => void startFree()} accessibilityLabel="Iniciar entrenamiento libre">
                Iniciar Entrenamiento Libre
              </Button>
              {profile.loading && !profile.data && !profile.error ? (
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
                <View style={{ gap: space[4] }}>
                  {currentWorkout.data ? (
                    <Card variant="hero" title="Sesión en curso">
                      <View style={{ gap: space[2] }}>
                        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                          <Text style={{ color: colors.text, fontFamily: fontFamily.bodyBold, fontSize: 16 }}>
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

                  {plan && !currentWorkout.data && pickPending ? <Card><Skeleton width="60%" height={20} /><Skeleton width="40%" height={14} /></Card> : null}
                  {plan && !currentWorkout.data && !pickPending && pick ? (
                    <Card variant={pick.mode === "today" ? "hero" : "default"} title={pick.mode === "today" ? "Tu entrenamiento de hoy" : "Tu siguiente sesión"}>
                      <View style={{ gap: space[2] }}>
                        {pickBadge(pick) ? <View style={{ flexDirection: "row" }}><Badge tone={pick.mode === "today" ? "primary" : "neutral"}>{pickBadge(pick)}</Badge></View> : null}
                        <Heading level={3}>{pick.session.name}</Heading>
                        <Muted>{pick.session.exercises.length} ejercicios · ~{pick.session.est_minutes} min estimados</Muted>
                        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }} accessibilityLabel="Ejercicios de la sesión">
                          {pick.session.exercises.slice(0, 4).map((e, i) => (
                            <View key={i} style={{ maxWidth: "100%", paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1, borderColor: color.border, backgroundColor: color.surface }}>
                              <Text numberOfLines={1} style={{ fontSize: 12, color: color["text-secondary"], fontFamily: fontFamily.body }}>{e.exercise_name}</Text>
                            </View>
                          ))}
                          {pick.session.exercises.length > 4 ? <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1, borderStyle: "dashed", borderColor: color.border }}><Text style={{ fontSize: 12, color: color["text-secondary"], fontFamily: fontFamily.body }}>{`+${pick.session.exercises.length - 4} más`}</Text></View> : null}
                        </View>
                        {pick.mode === "next" ? <Muted>{pick.restDay ? "Hoy no tienes sesión programada." : "Hoy ya has entrenado. ¡Buen trabajo!"}</Muted> : null}
                        <Button size="md" icon="play" variant={pick.mode === "today" ? "primary" : "secondary"} onPress={() => void startSession(pick.session)}>
                          Comenzar sesión
                        </Button>
                      </View>
                    </Card>
                  ) : null}

                  <Card
                    title="Tu perfil deportivo"
                    action={<Button variant="ghost" size="sm" icon="edit-2" onPress={() => setEditing(true)}>Editar perfil</Button>}
                  >
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
                      <Badge tone="primary">{GOALS[p.goal] ?? p.goal}</Badge>
                      <Badge tone="info">{LEVELS[p.experience_level] ?? p.experience_level}</Badge>
                      <Badge tone="neutral">{`${p.days_per_week} d/sem · ${p.session_minutes} min`}</Badge>
                    </View>
                    {p.limitations.length > 0 ? (
                      <Muted>Limitaciones: {p.limitations.map((l) => label(JOINTS, l)).join(", ")}</Muted>
                    ) : null}
                  </Card>

                  <RegenerateButton hasPlan={Boolean(plan)} busy={act.busy} onConfirm={() => void generate()} />
                  {plan ? <Muted>La rutina activa actual se archivará al regenerar.</Muted> : null}
                  {act.error ? <Alert tone="danger">{act.error}</Alert> : null}
                  {plans.error ? <Alert tone="danger">{plans.error}</Alert> : null}

                  {full.loading && !plan && activeId ? (
                    <Loading />
                  ) : plan ? (
                    <PlanView plan={plan} onStartSession={startSession} onEditSession={setEditingSession} done={doneThisWeek(history.data ?? [])} highlight={pick ? { id: pick.session.id, label: pick.mode === "today" ? "Hoy toca" : "Siguiente" } : undefined} />
                  ) : (
                    <Card><Empty icon="clipboard">Aún no tienes rutina. Genera la primera con el botón de arriba.</Empty></Card>
                  )}
                  <Alert tone="info">{MEDICAL_NOTICE}</Alert>
                  {editingSession && plan ? (
                    <SessionEditorModal plan={plan} session={editingSession} onClose={() => setEditingSession(null)} onSaved={() => void full.reload()} />
                  ) : null}
                </View>
              ) : null}
            </>
          )}

          {subTab === "classes" && <ClassesView />}

          {subTab === "catalog" && <ExerciseCatalogView />}
        </>
      )}
    </Screen>
  );
}
