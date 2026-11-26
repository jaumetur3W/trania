import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import {
  Alert,
  Badge,
  Button,
  Card,
  Chip,
  Field,
  Heading,
  Input,
  Loading,
  ModalDialog,
  Muted,
  ProgressBar,
} from "../ui";
import { useSession } from "../session";
import { useAction, useLoad } from "../lib/useLoad";
import { kg, mmss } from "../lib/format";
import { nextSetDefaults } from "../lib/liveWorkout";
import { REST_PRESETS, restSecondsFor, useRestPrefs, useRestTimer, type RestPrefs } from "../lib/restTimer";
import { AddExerciseModal } from "./AddExerciseModal";
import { PlateCalculatorModal } from "./PlateCalculatorModal";
import { SmartSwapModal } from "./SmartSwapModal";
import { WorkoutSummaryView } from "./WorkoutSummary";
import { MUSCLE, ROLE } from "../lib/labels";
import { color, radius, space } from "../theme/tokens";
import { fontFamily } from "../theme/typography";
import type { ExerciseLog, LoggedSet, WorkoutLog } from "../api";

const FEELINGS: { score: number; label: string }[] = [
  { score: 1, label: "Fatal" },
  { score: 2, label: "Mal" },
  { score: 3, label: "Normal" },
  { score: 4, label: "Bien" },
  { score: 5, label: "Genial" },
];

function Stepper({
  label,
  value,
  onChange,
  step,
  min = 0,
  max = 1000,
  unit,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  step: number;
  min?: number;
  max?: number;
  unit?: string;
}) {
  const bump = (d: number) => {
    const n = Math.min(max, Math.max(min, (Number(value) || 0) + d));
    onChange(String(Math.round(n * 100) / 100));
  };

  return (
    <View style={stepStyle.container}>
      <Muted style={stepStyle.label}>{label}</Muted>
      <View style={stepStyle.row}>
        <Button
          variant="secondary"
          size="xs"
          onPress={() => bump(-step)}
          accessibilityLabel={`Disminuir ${label}`}
        >
          −
        </Button>
        <View style={stepStyle.inputWrapper}>
          <Input
            value={value}
            keyboardType="decimal-pad"
            onChangeText={(t) => onChange(t.replace(",", "."))}
          />
        </View>
        <Button
          variant="secondary"
          size="xs"
          onPress={() => bump(step)}
          accessibilityLabel={`Aumentar ${label}`}
        >
          +
        </Button>
      </View>
      {unit ? <Muted style={stepStyle.unit}>{unit}</Muted> : null}
    </View>
  );
}

const stepStyle = StyleSheet.create({
  container: { flex: 1, gap: 4 },
  label: { fontSize: 13, textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space[1] },
  inputWrapper: { width: 72 },
  unit: { fontSize: 12, textAlign: "center" },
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
  onLoggedSet: (el: ExerciseLog, warmup: boolean) => void;
  canRemove: boolean;
}) {
  const { api } = useSession();
  const act = useAction();
  // Autocompletado: peso y repeticiones de la sesión anterior (o de la serie anterior de hoy)
  const initial = nextSetDefaults(el);
  const [weight, setWeight] = useState(String(initial.weight));
  const [reps, setReps] = useState(String(initial.reps));
  const [rir, setRir] = useState<number | null>(initial.rir);
  const [isWarmup, setIsWarmup] = useState(false);
  const [showSwap, setShowSwap] = useState(false);
  const [showPlates, setShowPlates] = useState(false);
  const [flash, setFlash] = useState<string[]>([]);
  const workingCount = el.sets.filter((s) => !s.is_warmup).length;
  useEffect(() => {
    const d = nextSetDefaults(el);
    setWeight(String(d.weight));
    setReps(String(d.reps));
    setRir(d.rir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [el.id, el.exercise_id, workingCount]);
  const equipmentIssue = (el.equipment_issue ?? []).length > 0;

  const workingSets = el.sets.filter((s) => !s.is_warmup).length;
  const isDone = workingSets >= el.target_sets;

  const logSet = async () => {
    const r = Number(reps);
    const w = Number(weight) || 0;
    if (!r || r <= 0) return;

    let created: LoggedSet | null = null;
    const ok = await act.run(async () => {
      created = await api.addSet(workoutId, el.id, {
        reps: r,
        weight_kg: w,
        rir: isWarmup ? null : rir,
        is_warmup: isWarmup,
      });
    });

    if (ok && created) {
      if ((created as LoggedSet).new_records?.length) {
        setFlash((created as LoggedSet).new_records);
      }
      onLoggedSet(el, isWarmup);
      onChange();
    }
  };

  const removeExercise = async () => {
    if (await act.run(() => api.removeExerciseFromWorkout(workoutId, el.id))) onChange();
  };

  const deleteSet = async (setId: string) => {
    if (await act.run(() => api.deleteSet(workoutId, setId))) {
      onChange();
    }
  };

  return (
    <Card>
      <View style={exStyle.header}>
        <View style={{ flex: 1 }}>
          <Heading level={2}>{el.exercise_name}</Heading>
          <Muted>
            {MUSCLE[el.primary_muscle] ?? el.primary_muscle} · objetivo{" "}
            {el.target_sets} × {el.reps_min}–{el.reps_max} · RIR {el.rir_target} · {el.rest_seconds}s descanso
          </Muted>
        </View>
        <Badge tone={isDone ? "success" : "info"}>
          {`${workingSets}/${el.target_sets}`}
        </Badge>
      </View>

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

      {el.last_session || el.best.est_1rm || el.suggestion_note ? (
        <View style={exStyle.metaBox}>
          {el.last_session ? (
            <Muted>
              Última vez: {el.last_session.sets.map((s) => `${s.weight_kg}kg×${s.reps}`).join(" · ")}
            </Muted>
          ) : null}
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

      {el.sets.length > 0 ? (
        <View style={exStyle.setList}>
          {el.sets.map((s) => (
            <View key={s.id} style={exStyle.setItem}>
              <View style={exStyle.setInfo}>
                <Badge tone={s.is_warmup ? "neutral" : "primary"}>
                  {s.is_warmup ? "Cal." : `#${s.set_number}`}
                </Badge>
                <Text style={exStyle.setDetails}>
                  {kg(s.weight_kg)} × {s.reps} reps
                </Text>
                {s.rir !== null ? <Muted>RIR {s.rir}</Muted> : null}
              </View>
              <Button
                variant="ghost"
                size="xs"
                icon="trash-2"
                accessibilityLabel={`Eliminar serie ${s.set_number}`}
                onPress={() => void deleteSet(s.id)}
              />
            </View>
          ))}
        </View>
      ) : null}

      {flash.length > 0 ? (
        <Alert tone="success">
          ¡Nueva marca conseguida! {flash.join(", ")}
        </Alert>
      ) : null}

      <View style={exStyle.steppersRow}>
        <Stepper label="Peso" value={weight} onChange={setWeight} step={2.5} unit="kg" />
        <Stepper label="Reps" value={reps} onChange={setReps} step={1} min={1} max={100} />
      </View>
      <Button variant="ghost" size="xs" icon="disc" onPress={() => setShowPlates(true)} accessibilityLabel="Calculadora de discos">
        Calculadora de discos
      </Button>

      {!isWarmup ? (
        <Field label="RIR (Repeticiones en reserva)">
          <View style={exStyle.rirRow}>
            {[0, 1, 2, 3, 4].map((n) => (
              <Chip
                key={n}
                label={String(n)}
                radio
                selected={rir === n}
                onPress={() => setRir(rir === n ? null : n)}
              />
            ))}
          </View>
        </Field>
      ) : null}

      <View style={exStyle.checkboxRow}>
        <Chip
          label="Serie de calentamiento"
          selected={isWarmup}
          onPress={() => setIsWarmup(!isWarmup)}
        />
      </View>

      {act.error ? <Alert tone="danger">{act.error}</Alert> : null}

      <Button
        size="md"
        icon="plus-circle"
        busy={act.busy}
        disabled={!Number(reps)}
        onPress={() => void logSet()}
      >
        Registrar serie
      </Button>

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
      <PlateCalculatorModal visible={showPlates} initialWeight={Number(weight) || 0} onClose={() => setShowPlates(false)} />
    </Card>
  );
}

const exStyle = StyleSheet.create({
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: space[2] },
  metaBox: { backgroundColor: color["surface-raised"], padding: space[3], borderRadius: radius.md, gap: 4 },
  setList: { gap: space[2], marginTop: space[1] },
  setItem: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: color["surface-raised"], paddingHorizontal: space[3], paddingVertical: space[2], borderRadius: radius.md },
  setInfo: { flexDirection: "row", alignItems: "center", gap: space[3] },
  setDetails: { color: color["text-primary"], fontFamily: fontFamily.bodyBold, fontSize: 15 },
  steppersRow: { flexDirection: "row", gap: space[4], marginTop: space[2] },
  rirRow: { flexDirection: "row", gap: space[2], flexWrap: "wrap" },
  checkboxRow: { marginTop: space[1] },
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
  const onLoggedSet = (el: ExerciseLog, warmup: boolean) => {
    if (prefs.auto) rest.start(restSecondsFor(el.rest_seconds, warmup, prefs));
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
  if (workout.loading && !log) return <Loading />;
  if (workout.error) return <Alert tone="danger">{workout.error}</Alert>;
  if (!log) return null;

  const totalTargetSets = log.exercises.reduce((acc, el) => acc + el.target_sets, 0);
  const totalCompletedSets = log.exercises.reduce(
    (acc, el) => acc + el.sets.filter((s) => !s.is_warmup).length,
    0
  );

  return (
    <View style={{ gap: space[4] }}>
      <View style={runStyle.topBar}>
        <View style={{ flex: 1 }}>
          <Heading level={2}>{log.session_name}</Heading>
          <Muted>
            {totalCompletedSets} de {totalTargetSets} series completadas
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
        <Card style={runStyle.timerCard}>
          <View style={runStyle.timerRow}>
            <View>
              <Muted>Tiempo de descanso</Muted>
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
        </Card>
      ) : null}
      <RestSettings prefs={prefs} onChange={updatePrefs} />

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
  topBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space[2] },
  timerCard: { backgroundColor: color["surface-raised"], borderColor: color.secondary, borderWidth: 1 },
  timerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  timerText: { color: color.secondary, fontFamily: fontFamily.heading, fontSize: 28 },
  timerButtons: { flexDirection: "row", gap: space[2] },
  bottomActions: { gap: space[3], marginTop: space[4], marginBottom: space[6] },
});
