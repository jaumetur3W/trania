import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import {
  Alert,
  Badge,
  Button,
  Card,
  Chip,
  Field,
  Heading,
  Icon,
  Input,
  Loading,
  ModalDialog,
  Muted,
  ProgressBar,
} from "../ui";
import { useSession } from "../session";
import { useAction, useLoad } from "../lib/useLoad";
import { kg, mmss } from "../lib/format";
import { buildRows, extraAfterRemove, parseDraft, pendingDraft, type Draft, type LoadHint, type TableRow } from "../lib/setTable";
import { REST_PRESETS, restSecondsFor, useRestPrefs, useRestTimer, type RestPrefs } from "../lib/restTimer";
import { AddExerciseModal } from "./AddExerciseModal";
import { PlateCalculatorModal } from "./PlateCalculatorModal";
import { ExerciseHelp } from "./ExerciseHelp";
import { ExerciseThumb } from "../exercises/ExerciseThumb";
import { SmartSwapModal } from "./SmartSwapModal";
import { CardioSection, WarmupSection } from "./SessionExtras";
import { WorkoutSummaryView } from "./WorkoutSummary";
import { MUSCLE_LABEL, label } from "../lib/labels";
import { color, radius, space } from "../theme/tokens";
import { alpha, fontFamily } from "../theme/typography";
import { useBrand } from "../brand";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ExerciseLog, LoggedSet, WorkoutLog } from "../api";

const FEELINGS: { score: number; label: string }[] = [
  { score: 1, label: "Fatal" },
  { score: 2, label: "Mal" },
  { score: 3, label: "Normal" },
  { score: 4, label: "Bien" },
  { score: 5, label: "Genial" },
];

interface RowProps {
  row: TableRow;
  defaults: Draft;
  busy: boolean;
  invalid: boolean;
  /** Primera serie pendiente: se resalta para saber cuál toca. */
  current?: boolean;
  /** Fila pendiente: registra la serie. Fila hecha: guarda la corrección. Devuelve si se guardó. */
  onCommit: (row: TableRow, draft: Draft) => Promise<boolean>;
  onUndo: (row: TableRow) => void;
  /** Quita la fila de la tabla; si la serie estaba hecha, también la borra. Devuelve si se quitó. */
  onRemove: (row: TableRow) => Promise<boolean>;
}

/** Una fila de la tabla: SERIE · ANTERIOR · KG · REPS · RIR · ✓ · eliminar. Lo escrito se conserva aunque cambien los valores por defecto. */
function SetRow({ row, defaults, busy, invalid, current, onCommit, onUndo, onRemove }: RowProps) {
  const { colors } = useBrand();
  const [touched, setTouched] = useState<Partial<Draft>>({});
  const logged = row.kind === "logged";
  const what = row.warmup ? "calentamiento" : `serie ${row.label}`;
  const value = (f: keyof Draft) => touched[f] ?? defaults[f];
  const draft = (): Draft => ({ weight: value("weight"), reps: value("reps"), rir: value("rir") });
  const edit = (f: keyof Draft, v: string) => setTouched((t) => ({ ...t, [f]: f === "weight" ? v.replace(",", ".") : v }));
  const submit = async () => {
    if (await onCommit(row, draft())) setTouched({});
  };
  // En las series ya hechas, lo escrito se guarda al salir del campo
  const saveEdit = () => {
    if (logged && Object.keys(touched).length) void submit();
  };
  const cell = (f: keyof Draft, label: string, width: number, keyboard: "decimal-pad" | "number-pad") => (
    <TextInput
      style={[tbl.input, { width }, logged && tbl.inputDone, invalid && tbl.inputInvalid, f === "rir" && row.warmup && tbl.inputOff]}
      accessibilityLabel={`${label} ${what}`}
      keyboardType={keyboard}
      value={value(f)}
      editable={!(f === "rir" && row.warmup)}
      placeholder={f === "rir" && row.warmup ? "—" : undefined}
      placeholderTextColor={color["text-secondary"]}
      selectTextOnFocus
      selectionColor={color.primary}
      onChangeText={(v) => edit(f, v)}
      onBlur={saveEdit}
      onSubmitEditing={() => (logged ? saveEdit() : void submit())}
    />
  );
  return (
    <View
      style={[tbl.row, logged && tbl.rowDone, current && { borderColor: colors.primary, backgroundColor: alpha(colors.primary, 0.08) }]}
      accessible={false}
      accessibilityLabel={logged ? `${what} ${row.warmup ? "hecho" : "hecha"}` : `${what} pendiente`}
    >
      <Text style={[tbl.n, row.warmup && tbl.nWarm]}>{row.label}</Text>
      <Text style={tbl.prev} numberOfLines={1}>{row.previous ?? "—"}</Text>
      {cell("weight", "Peso", 62, "decimal-pad")}
      {cell("reps", "Repeticiones", 50, "number-pad")}
      {cell("rir", "RIR", 40, "number-pad")}
      <Pressable
        style={[tbl.check, !logged && current && { borderColor: colors.primary, backgroundColor: alpha(colors.primary, 0.16) }, logged && tbl.checkOn]}
        disabled={busy}
        hitSlop={3}
        accessibilityRole="button"
        accessibilityLabel={logged ? `Deshacer ${what}` : `Registrar ${what}`}
        accessibilityState={{ checked: logged, disabled: busy }}
        onPress={() => (logged ? onUndo(row) : void submit())}
      >
        <Icon name="check" size={18} tint={logged ? color["primary-contrast"] : current ? colors.primary : color["text-secondary"]} />
      </Pressable>
      <Pressable
        style={tbl.remove}
        disabled={busy}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel={`Eliminar ${what}`}
        accessibilityState={{ disabled: busy }}
        // las filas se identifican por posición: lo escrito aquí no debe pasar a la que ocupe su sitio
        onPress={async () => { if (await onRemove(row)) setTouched({}); }}
      >
        <Icon name="trash-2" size={16} tint={color["text-secondary"]} />
      </Pressable>
    </View>
  );
}

const tbl = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: space[2] },
  headText: { color: color["text-secondary"], fontFamily: fontFamily.bodyBold, fontSize: 10, letterSpacing: 0.5, textTransform: "uppercase", textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: space[2], paddingVertical: 6, borderRadius: radius.md, backgroundColor: color["surface-raised"], borderWidth: 1, borderColor: "transparent" },
  rowDone: { borderColor: alpha(color.success, 0.5), backgroundColor: alpha(color.success, 0.08) },
  n: { width: 22, textAlign: "center", color: color["text-primary"], fontFamily: fontFamily.heading, fontSize: 15 },
  nWarm: { color: color.warning },
  prev: { flex: 1, minWidth: 40, color: color["text-secondary"], fontFamily: fontFamily.body, fontSize: 12 },
  input: { height: 36, paddingHorizontal: 2, textAlign: "center", color: color["text-primary"], fontFamily: fontFamily.heading, fontSize: 16, backgroundColor: color.background, borderColor: color.border, borderWidth: 1, borderRadius: radius.md },
  inputDone: { backgroundColor: "transparent", borderColor: "transparent" },
  inputInvalid: { borderColor: color.danger },
  inputOff: { opacity: 0.5 },
  check: { width: 38, height: 36, alignItems: "center", justifyContent: "center", borderRadius: radius.md, borderWidth: 1, borderColor: color.border, backgroundColor: color.background },
  checkOn: { backgroundColor: color.success, borderColor: color.success },
  remove: { width: 24, height: 36, alignItems: "center", justifyContent: "center" },
});

function ExerciseRunnerCard({
  el,
  workoutId,
  onChange,
  onLoggedSet,
  canRemove,
}: {
  el: ExerciseLog;
  workoutId: string;
  onChange: () => void;
  onLoggedSet: (el: ExerciseLog, warmup: boolean, rir?: number | null) => void;
  canRemove: boolean;
}) {
  const { api } = useSession();
  const act = useAction();
  const [extra, setExtra] = useState(0); // series de trabajo añadidas por encima del objetivo
  const [pendingWarm, setPendingWarm] = useState(0); // filas de calentamiento añadidas y aún sin registrar
  const [hint, setHint] = useState<LoadHint | null>(null); // «has llegado al objetivo → prueba más peso» (a la espera)
  const [applied, setApplied] = useState<LoadHint | null>(null); // subida aceptada: manda en los valores de las filas pendientes
  const [badRow, setBadRow] = useState<string | null>(null);
  const [showSwap, setShowSwap] = useState(false);
  const [showPlates, setShowPlates] = useState(false);
  const [flash, setFlash] = useState<string[]>([]);
  const equipmentIssue = (el.equipment_issue ?? []).length > 0;

  const workingSets = el.sets.filter((s) => !s.is_warmup).length;
  const isDone = workingSets >= el.target_sets;
  const rows = buildRows(el, extra, pendingWarm);
  const currentKey = rows.find((r) => r.kind === "pending")?.key;
  const firstWork = rows.find((r) => r.kind === "pending" && !r.warmup);
  const plateWeight = Number(firstWork ? pendingDraft(el, firstWork, applied).weight : el.suggested_weight_kg ?? 0) || 0;

  const commit = async (row: TableRow, d: Draft): Promise<boolean> => {
    const body = parseDraft(d, row.warmup);
    if (!body) {
      setBadRow(row.key);
      return false;
    }
    setBadRow(null);
    if (row.kind === "logged") {
      return act.run(async () => {
        await api.updateSet(workoutId, row.set!.id, { reps: body.reps, weight_kg: body.weight_kg, rir: body.rir });
        onChange();
      });
    }
    let created: LoggedSet | null = null;
    const ok = await act.run(async () => {
      created = await api.addSet(workoutId, el.id, body);
    });
    if (!ok || !created) return false;
    const c = created as LoggedSet;
    setFlash(c.new_records ?? []);
    setApplied(null);
    setHint(c.next_load_hint ?? null);
    if (row.warmup) setPendingWarm((n) => Math.max(0, n - 1));
    else if (workingSets >= el.target_sets) setExtra((n) => Math.max(0, n - 1));
    onLoggedSet(el, row.warmup, c.rir);
    onChange();
    return true;
  };

  const undo = async (row: TableRow) => {
    if (await act.run(() => api.deleteSet(workoutId, row.set!.id))) {
      setHint(null);
      onChange();
    }
  };

  const remove = async (row: TableRow): Promise<boolean> => {
    if (row.kind === "logged") {
      if (!(await act.run(() => api.deleteSet(workoutId, row.set!.id)))) return false;
      setHint(null);
      onChange();
    }
    setBadRow(null);
    if (row.warmup) {
      if (row.kind === "pending") setPendingWarm((n) => Math.max(0, n - 1));
    } else setExtra((n) => extraAfterRemove(el, row, n));
    return true;
  };

  const removeExercise = async () => {
    if (await act.run(() => api.removeExerciseFromWorkout(workoutId, el.id))) onChange();
  };

  return (
    <Card style={exStyle.card}>
      <View style={exStyle.header}>
        <ExerciseThumb id={el.exercise_id} muscle={el.primary_muscle} width={88} smooth done={isDone} />
        <View style={{ flex: 1 }}>
          <Heading level={2} style={exStyle.title}>{el.exercise_name}</Heading>
          <Muted style={exStyle.subtitle}>
            {label(MUSCLE_LABEL, el.primary_muscle)} · objetivo{" "}
            {el.target_sets} × {el.reps_min}–{el.reps_max} · RIR {el.rir_target} · {el.rest_seconds}s descanso
          </Muted>
        </View>
        <Badge tone={isDone ? "success" : "info"}>
          {`${workingSets}/${el.target_sets}`}
        </Badge>
      </View>

      {el.last_session ? (
        <Muted>
          {`Última vez (${new Date(`${el.last_session.on}T12:00:00`).toLocaleDateString("es-ES", { day: "numeric", month: "short" })}): ${el.last_session.sets.map((s) => `${kg(s.weight_kg)} × ${s.reps}`).join(" · ")}`}
        </Muted>
      ) : null}
      <ExerciseHelp
        name={el.exercise_name}
        ctx={{ role: el.role ?? null, sets: el.target_sets, reps_min: el.reps_min, reps_max: el.reps_max, rest_seconds: el.rest_seconds, rir_target: el.rir_target,
          justification: el.justification, last: el.last_session, suggested_weight_kg: el.suggested_weight_kg, suggestion_note: el.suggestion_note }}
      />

      {equipmentIssue && el.sets.length === 0 ? (
        <Alert tone="warning">
          {`Incidencia: el equipo que necesita este ejercicio (${(el.equipment_issue ?? []).join(", ")}) está fuera de servicio en tu gimnasio.`}
        </Alert>
      ) : null}

      <ProgressBar
        label={`Progreso de series de ${el.exercise_name}`}
        value={workingSets}
        max={el.target_sets}
      />

      {el.best.est_1rm || el.suggestion_note ? (
        <View style={exStyle.metaBox}>
          {el.best.est_1rm ? (
            <Muted>Mejor 1RM estimado: {kg(el.best.est_1rm)}</Muted>
          ) : null}
          {el.suggestion_note ? (
            <Alert tone="success">
              {el.suggestion_note}
              {el.suggested_weight_kg ? ` → ${kg(el.suggested_weight_kg)}` : ""}
            </Alert>
          ) : null}
        </View>
      ) : null}

      <View style={exStyle.table} accessibilityLabel={`Series de ${el.exercise_name}`}>
        <View style={tbl.head} importantForAccessibility="no-hide-descendants">
          <Text style={[tbl.headText, { width: 22 }]}>#</Text>
          <Text style={[tbl.headText, { flex: 1, minWidth: 40, textAlign: "left" }]}>Anterior</Text>
          <Text style={[tbl.headText, { width: 62 }]}>Kg</Text>
          <Text style={[tbl.headText, { width: 50 }]}>Reps</Text>
          <Text style={[tbl.headText, { width: 40 }]}>RIR</Text>
          <View style={{ width: 38 }} />
          <View style={{ width: 24 }} />
        </View>
        {rows.map((row) => (
          <SetRow
            key={row.key}
            row={row}
            busy={act.busy}
            invalid={badRow === row.key}
            current={row.key === currentKey}
            onCommit={commit}
            onUndo={undo}
            onRemove={remove}
            defaults={
              row.kind === "logged"
                ? { weight: String(row.set!.weight_kg), reps: String(row.set!.reps), rir: row.set!.rir === null ? "" : String(row.set!.rir) }
                : pendingDraft(el, row, applied)
            }
          />
        ))}
      </View>

      {hint ? (
        <Alert tone="success">
          {`¡Objetivo alcanzado! ${hint.message}`}
        </Alert>
      ) : null}
      {hint ? (
        <View style={exStyle.hintActions}>
          <Button size="sm" onPress={() => { setApplied(hint); setHint(null); }}>
            {`Subir a ${kg(hint.to_kg)}`}
          </Button>
          <Button size="sm" variant="ghost" onPress={() => setHint(null)}>
            Ahora no
          </Button>
        </View>
      ) : null}
      {applied ? (
        <Muted>{`Las próximas series están a ${kg(applied.to_kg)} · ${applied.reps_min}–${applied.reps_max} reps.`}</Muted>
      ) : null}

      {flash.length > 0 ? (
        <Alert tone="success">
          ¡Nueva marca conseguida! {flash.join(", ")}
        </Alert>
      ) : null}
      {badRow ? (
        <Alert tone="danger">Revisa los valores: peso de 0 a 1000 kg, 1 a 100 repeticiones y RIR de 0 a 10.</Alert>
      ) : null}
      {act.error ? <Alert tone="danger">{act.error}</Alert> : null}

      <View style={exStyle.addRow}>
        <Button variant="secondary" size="sm" icon="plus" onPress={() => setExtra((n) => n + 1)} accessibilityLabel="Añadir serie">
          Añadir serie
        </Button>
        <Button variant="ghost" size="sm" icon="plus" onPress={() => setPendingWarm((n) => n + 1)} accessibilityLabel="Añadir calentamiento">
          Calentamiento
        </Button>
        <Button variant="ghost" size="sm" icon="disc" onPress={() => setShowPlates(true)} accessibilityLabel="Calculadora de discos">
          Discos
        </Button>
      </View>

      {el.sets.length === 0 ? (
        <View style={{ gap: space[2] }}>
          <Button
            variant={equipmentIssue ? "primary" : "secondary"}
            size="sm"
            icon="zap"
            onPress={() => setShowSwap(true)}
            accessibilityLabel="Smart Swap: cambiar ejercicio"
          >
            Smart Swap
          </Button>
          {canRemove ? (
            <Button variant="ghost" size="xs" icon="trash-2" onPress={() => void removeExercise()}>
              Quitar ejercicio
            </Button>
          ) : null}
        </View>
      ) : null}

      <SmartSwapModal visible={showSwap} exerciseLog={el} workoutId={workoutId} onDone={onChange} onClose={() => setShowSwap(false)} />
      <PlateCalculatorModal visible={showPlates} initialWeight={plateWeight} onClose={() => setShowPlates(false)} />
    </Card>
  );
}

const exStyle = StyleSheet.create({
  card: { padding: space[3], gap: space[2] },
  title: { fontSize: 16, lineHeight: 20 },
  subtitle: { fontSize: 12 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: space[2] },
  metaBox: { backgroundColor: color["surface-raised"], padding: space[2], borderRadius: radius.md, gap: 4 },
  table: { gap: 3 },
  hintActions: { flexDirection: "row", gap: space[2] },
  addRow: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});

function FinishModal({
  visible,
  workoutId,
  onDone,
  onClose,
}: {
  visible: boolean;
  workoutId: string;
  onDone: (log: WorkoutLog) => void;
  onClose: () => void;
}) {
  const { api } = useSession();
  const act = useAction();
  const [feeling, setFeeling] = useState<number | null>(4);
  const [notes, setNotes] = useState("");

  const submit = async () => {
    let finished: WorkoutLog | null = null;
    const ok = await act.run(async () => {
      finished = await api.finishWorkout(workoutId, { feeling, notes: notes.trim() || null });
    });
    if (ok && finished) {
      onDone(finished);
      onClose();
    }
  };

  return (
    <ModalDialog visible={visible} title="Terminar sesión" onClose={onClose}>
      <ScrollView contentContainerStyle={{ gap: space[4] }} showsVerticalScrollIndicator={false}>
        <Field label="¿Cómo te has sentido hoy?">
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
            {FEELINGS.map((f) => (
              <Chip
                key={f.score}
                label={f.label}
                radio
                selected={feeling === f.score}
                onPress={() => setFeeling(f.score)}
              />
            ))}
          </View>
        </Field>

        <Input
          label="Notas de la sesión (opcional)"
          value={notes}
          multiline
          onChangeText={setNotes}
          hint="Molestias, sensaciones de fatiga, equipo utilizado..."
        />

        {act.error ? <Alert tone="danger">{act.error}</Alert> : null}

        <Button size="md" icon="check" busy={act.busy} onPress={() => void submit()}>
          Guardar y finalizar
        </Button>
        <Button variant="ghost" onPress={onClose}>
          Continuar entrenando
        </Button>
      </ScrollView>
    </ModalDialog>
  );
}

export function WorkoutRunner({
  workoutId,
  onFinished,
  onExit,
}: {
  workoutId: string;
  onFinished: () => void;
  onExit: () => void;
}) {
  const { api } = useSession();
  const workout = useLoad(() => api.workoutLog(workoutId), [api, workoutId]);
  const act = useAction();
  const [showFinishModal, setShowFinishModal] = useState(false);
  const [summaryLog, setSummaryLog] = useState<WorkoutLog | null>(null);

  // Descanso: basado en marca de tiempo + notificación local (sigue en segundo plano)
  const { prefs, update: updatePrefs } = useRestPrefs();
  const rest = useRestTimer();
  const [showAdd, setShowAdd] = useState(false);
  const onLoggedSet = (el: ExerciseLog, warmup: boolean, rir?: number | null) => {
    if (prefs.auto) rest.start(restSecondsFor(el.rest_seconds, warmup, prefs, rir));
  };

  const abandon = async () => {
    if (await act.run(() => api.abandonWorkout(workoutId))) {
      onExit();
    }
  };

  if (summaryLog) {
    return (
      <WorkoutSummaryView
        log={summaryLog}
        onClose={() => {
          onFinished();
          onExit();
        }}
      />
    );
  }

  const log = workout.data;
  if (workout.loading && !log) return <RunnerLayout><Loading /></RunnerLayout>;
  if (workout.error) return <RunnerLayout><Alert tone="danger">{workout.error}</Alert></RunnerLayout>;
  if (!log) return null;

  const totalTargetSets = log.exercises.reduce((acc, el) => acc + el.target_sets, 0);
  const totalCompletedSets = log.exercises.reduce(
    (acc, el) => acc + el.sets.filter((s) => !s.is_warmup).length,
    0
  );

  const pct = Math.round((totalCompletedSets / Math.max(1, totalTargetSets)) * 100);
  const pinned = (
    <View style={{ gap: space[2] }}>
      <View style={runStyle.topBar}>
        <Button size="sm" variant="ghost" icon="chevron-down" onPress={onExit} accessibilityLabel="Minimizar y volver a la rutina" />
        <View style={{ flex: 1 }}>
          <Heading level={3} style={{ fontSize: 18 }}>{log.session_name}</Heading>
          <Muted style={{ fontSize: 13 }}>
            {totalCompletedSets} de {totalTargetSets} series completadas · {pct}%
          </Muted>
        </View>
        <Button size="xs" variant="secondary" icon="check-circle" onPress={() => setShowFinishModal(true)}>
          Terminar
        </Button>
      </View>
      <ProgressBar
        label="Progreso total del entrenamiento"
        value={totalCompletedSets}
        max={Math.max(1, totalTargetSets)}
      />
      {rest.secondsLeft > 0 ? (
        <View style={[runStyle.timerCard, { borderColor: alpha(color.secondary, 0.6), backgroundColor: alpha(color.secondary, 0.12) }]}>
          <View style={runStyle.timerRow}>
            <View>
              <Muted style={{ fontSize: 12 }}>Tiempo de descanso</Muted>
              <Text style={runStyle.timerText} accessibilityLiveRegion="polite">{mmss(rest.secondsLeft)}</Text>
            </View>
            <View style={runStyle.timerButtons}>
              <Button size="xs" variant="secondary" onPress={() => rest.add(-15)}>
                -15s
              </Button>
              <Button size="xs" variant="secondary" onPress={() => rest.add(30)}>
                +30s
              </Button>
              <Button size="xs" variant="ghost" onPress={rest.stop}>
                Omitir
              </Button>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );

  return (
    <RunnerLayout pinned={pinned}>
      <RestSettings prefs={prefs} onChange={updatePrefs} />

      <WarmupSection items={log.warmup} />

      {log.exercises.map((el) => (
        <ExerciseRunnerCard
          key={el.id}
          el={el}
          workoutId={workoutId}
          onChange={() => void workout.reload()}
          onLoggedSet={onLoggedSet}
          canRemove={log.source === "free"}
        />
      ))}

      <CardioSection cardio={log.cardio} />

      {log.source === "free" ? (
        <Button variant="secondary" size="sm" icon="plus" onPress={() => setShowAdd(true)}>
          Añadir ejercicio
        </Button>
      ) : null}
      <AddExerciseModal visible={showAdd} workoutId={workoutId} onDone={() => void workout.reload()} onClose={() => setShowAdd(false)} />

      <View style={runStyle.bottomActions}>
        <Button size="md" icon="check" onPress={() => setShowFinishModal(true)}>
          Terminar sesión
        </Button>
        <Button variant="danger" size="sm" icon="x-circle" busy={act.busy} onPress={() => void abandon()}>
          Abandonar entrenamiento
        </Button>
        <Button variant="ghost" size="sm" onPress={onExit}>
          Minimizar y volver a la rutina
        </Button>
      </View>

      <FinishModal
        visible={showFinishModal}
        workoutId={workoutId}
        onDone={(finished) => {
          setSummaryLog(finished);
          onFinished();
        }}
        onClose={() => setShowFinishModal(false)}
      />
    </RunnerLayout>
  );
}

/** Esqueleto del runner: cabecera FIJA (progreso y descanso siempre a la vista) y las series en un scroll propio. */
function RunnerLayout({ pinned, children }: { pinned?: ReactNode; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { colors } = useBrand();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {pinned ? (
        <View style={[runStyle.pinned, { paddingTop: insets.top + space[2], backgroundColor: colors.surface, borderBottomColor: colors.border }]}>{pinned}</View>
      ) : null}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[runStyle.content, !pinned && { paddingTop: insets.top + space[4] }]} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </View>
  );
}

function RestSettings({ prefs, onChange }: { prefs: RestPrefs; onChange: (p: RestPrefs) => void }) {
  const [open, setOpen] = useState(false);
  const label = prefs.auto ? (prefs.fixedSeconds ? `Descanso automático: ${mmss(prefs.fixedSeconds)}` : "Descanso automático: el de cada ejercicio") : "Descanso manual";
  return (
    <View style={{ gap: space[2] }}>
      <Button variant="ghost" size="xs" icon="clock" onPress={() => setOpen(!open)} accessibilityLabel="Configurar descanso">
        {label}
      </Button>
      {open ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
          <Chip label="Automático" selected={prefs.auto} onPress={() => onChange({ ...prefs, auto: !prefs.auto })} />
          {[null, ...REST_PRESETS].map((sec) => (
            <Chip key={String(sec)} label={sec ? mmss(sec) : "Del ejercicio"} radio selected={prefs.fixedSeconds === sec} onPress={() => onChange({ ...prefs, fixedSeconds: sec })} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const runStyle = StyleSheet.create({
  pinned: { paddingHorizontal: space[4], paddingBottom: space[3], borderBottomWidth: 1 },
  content: { padding: space[4], gap: space[4], paddingBottom: space[6] },
  topBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space[2] },
  timerCard: { borderWidth: 1, borderRadius: radius.lg, padding: space[3] },
  timerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  timerText: { color: color.secondary, fontFamily: fontFamily.heading, fontSize: 28, fontVariant: ["tabular-nums"] },
  timerButtons: { flexDirection: "row", gap: space[2] },
  bottomActions: { gap: space[3], marginTop: space[4], marginBottom: space[6] },
});
