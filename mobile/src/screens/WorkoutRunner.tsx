import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, Vibration, View } from "react-native";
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
import { defaultWeight, kg, mmss } from "../lib/format";
import { MUSCLE, ROLE } from "../lib/labels";
import { color, radius, space } from "../theme/tokens";
import { fontFamily } from "../theme/typography";
import type { ExerciseLog, LoggedSet, Recommendation, WorkoutLog } from "../api";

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
          size="sm"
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
          size="sm"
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

function SubstituteModal({
  visible,
  exerciseLog,
  workoutId,
  onDone,
  onClose,
}: {
  visible: boolean;
  exerciseLog: ExerciseLog;
  workoutId: string;
  onDone: () => void;
  onClose: () => void;
}) {
  const { api } = useSession();
  const alts = useLoad(() => api.exerciseAlternatives(exerciseLog.exercise_id), [api, exerciseLog.exercise_id]);
  const act = useAction();

  const selectAlt = async (altId: string) => {
    if (await act.run(() => api.substituteExercise(workoutId, exerciseLog.id, altId))) {
      onDone();
      onClose();
    }
  };

  return (
    <ModalDialog visible={visible} title={`Sustituir ${exerciseLog.exercise_name}`} onClose={onClose}>
      <ScrollView contentContainerStyle={{ gap: space[3] }} showsVerticalScrollIndicator={false}>
        <Muted>
          Alternativas compatibles con tu material y limitaciones para la misma zona muscular.
        </Muted>
        {alts.loading && !alts.data ? <Loading /> : null}
        {alts.error ? <Alert tone="danger">{alts.error}</Alert> : null}
        {alts.data && alts.data.length === 0 ? (
          <Muted>No hay alternativas compatibles disponibles.</Muted>
        ) : null}
        {alts.data?.map((a) => (
          <Button
            key={a.id}
            variant="secondary"
            size="md"
            busy={act.busy}
            onPress={() => void selectAlt(a.id)}
          >
            {a.name}
          </Button>
        ))}
      </ScrollView>
    </ModalDialog>
  );
}

function ExerciseRunnerCard({
  el,
  workoutId,
  onChange,
  onLoggedSet,
}: {
  el: ExerciseLog;
  workoutId: string;
  onChange: () => void;
  onLoggedSet: (restSec: number) => void;
}) {
  const { api } = useSession();
  const act = useAction();
  const lastTop = el.last_session ? Math.max(0, ...el.last_session.sets.map((s) => s.weight_kg)) : null;
  const [weight, setWeight] = useState(String(defaultWeight(el.sets, el.suggested_weight_kg, lastTop)));
  const [reps, setReps] = useState(String(el.sets.filter((s) => !s.is_warmup).slice(-1)[0]?.reps ?? el.reps_max));
  const [rir, setRir] = useState<number | null>(el.rir_target);
  const [isWarmup, setIsWarmup] = useState(false);
  const [showSubModal, setShowSubModal] = useState(false);
  const [flash, setFlash] = useState<string[]>([]);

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
      onLoggedSet(isWarmup ? Math.min(el.rest_seconds, 60) : el.rest_seconds);
      onChange();
    }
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
                size="sm"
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
        size="lg"
        icon="plus-circle"
        busy={act.busy}
        disabled={!Number(reps)}
        onPress={() => void logSet()}
      >
        Registrar serie
      </Button>

      {el.sets.length === 0 ? (
        <Button variant="ghost" size="sm" icon="refresh-cw" onPress={() => setShowSubModal(true)}>
          Sustituir ejercicio
        </Button>
      ) : null}

      <SubstituteModal
        visible={showSubModal}
        exerciseLog={el}
        workoutId={workoutId}
        onDone={onChange}
        onClose={() => setShowSubModal(false)}
      />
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

        <Button size="lg" icon="check" busy={act.busy} onPress={() => void submit()}>
          Guardar y finalizar
        </Button>
        <Button variant="ghost" onPress={onClose}>
          Continuar entrenando
        </Button>
      </ScrollView>
    </ModalDialog>
  );
}

function WorkoutSummaryView({
  log,
  onClose,
}: {
  log: WorkoutLog;
  onClose: () => void;
}) {
  return (
    <View style={{ gap: space[4] }}>
      <Card title="¡Sesión completada!">
        <Muted>{log.session_name}</Muted>
      </Card>

      {log.new_records && log.new_records.length > 0 ? (
        <Card title="Nuevas marcas conseguidas">
          <View style={{ gap: space[2] }}>
            {log.new_records.map((r, i) => (
              <Alert key={i} tone="success">
                {r}
              </Alert>
            ))}
          </View>
        </Card>
      ) : null}

      {log.recommendations && log.recommendations.length > 0 ? (
        <Card title="Recomendaciones para la próxima sesión">
          <View style={{ gap: space[3] }}>
            {log.recommendations.map((rec) => (
              <View key={rec.id} style={{ gap: 4 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Badge tone="info">{rec.kind}</Badge>
                  {rec.exercise_name ? <Text style={{ color: color["text-primary"], fontFamily: fontFamily.bodyBold }}>{rec.exercise_name}</Text> : null}
                </View>
                <Text style={{ color: color["text-primary"], fontFamily: fontFamily.body, fontSize: 14 }}>
                  {rec.message}
                </Text>
                {rec.reasons && rec.reasons.length > 0 ? (
                  <View style={{ gap: 2 }}>
                    <Muted>¿Por qué? (confianza {rec.confidence})</Muted>
                    {rec.reasons.map((reason, i) => (
                      <Muted key={i}>• {reason}</Muted>
                    ))}
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      <Button size="lg" onPress={onClose}>
        Volver a entrenar
      </Button>
    </View>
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

  // Temporizador de descanso
  const [restSecondsLeft, setRestSecondsLeft] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const startRestTimer = (seconds: number) => {
    if (timerRef.current) clearInterval(timerRef.current);
    setRestSecondsLeft(seconds);
    timerRef.current = setInterval(() => {
      setRestSecondsLeft((s) => {
        if (s <= 1) {
          if (timerRef.current) clearInterval(timerRef.current);
          try { Vibration.vibrate(300); } catch { /* no vibrate */ }
          return 0;
        }
        return s - 1;
      });
    }, 1000);
  };

  const stopRestTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setRestSecondsLeft(0);
  };

  const addRestTime = (sec: number) => {
    setRestSecondsLeft((s) => s + sec);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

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
        <Button size="sm" variant="secondary" icon="check-circle" onPress={() => setShowFinishModal(true)}>
          Terminar
        </Button>
      </View>

      <ProgressBar
        label="Progreso total del entrenamiento"
        value={totalCompletedSets}
        max={totalTargetSets}
      />

      {restSecondsLeft > 0 ? (
        <Card style={runStyle.timerCard}>
          <View style={runStyle.timerRow}>
            <View>
              <Muted>Tiempo de descanso</Muted>
              <Text style={runStyle.timerText}>{mmss(restSecondsLeft)}</Text>
            </View>
            <View style={runStyle.timerButtons}>
              <Button size="sm" variant="secondary" onPress={() => addRestTime(30)}>
                +30s
              </Button>
              <Button size="sm" variant="ghost" onPress={stopRestTimer}>
                Omitir
              </Button>
            </View>
          </View>
        </Card>
      ) : null}

      {log.exercises.map((el) => (
        <ExerciseRunnerCard
          key={el.id}
          el={el}
          workoutId={workoutId}
          onChange={() => void workout.reload()}
          onLoggedSet={startRestTimer}
        />
      ))}

      <View style={runStyle.bottomActions}>
        <Button size="lg" icon="check" onPress={() => setShowFinishModal(true)}>
          Terminar sesión
        </Button>
        <Button variant="danger" size="md" icon="x-circle" busy={act.busy} onPress={() => void abandon()}>
          Abandonar entrenamiento
        </Button>
        <Button variant="ghost" size="md" onPress={onExit}>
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

const runStyle = StyleSheet.create({
  topBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space[2] },
  timerCard: { backgroundColor: color["surface-raised"], borderColor: color.secondary, borderWidth: 1 },
  timerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  timerText: { color: color.secondary, fontFamily: fontFamily.heading, fontSize: 28 },
  timerButtons: { flexDirection: "row", gap: space[2] },
  bottomActions: { gap: space[3], marginTop: space[4], marginBottom: space[6] },
});
