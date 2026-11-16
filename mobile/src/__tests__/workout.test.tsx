import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { WorkoutRunner } from "../screens/WorkoutRunner";
import { SessionProvider } from "../session";
import type { ApiClient, LoggedSet, WorkoutLog } from "../api";

const mockWorkoutLog: WorkoutLog = {
  id: "w-1",
  member_id: "m-1",
  session_id: "s-1",
  session_name: "Torso A",
  status: "in_progress",
  started_at: "2026-11-10T10:00:00Z",
  finished_at: null,
  feeling: null,
  notes: null,
  new_records: [],
  recommendations: [],
  exercises: [
    {
      id: "el-1",
      exercise_id: "ex-bench",
      exercise_name: "Press de banca",
      primary_muscle: "chest",
      substituted_for_exercise_id: null,
      position: 1,
      target_sets: 3,
      reps_min: 8,
      reps_max: 10,
      rest_seconds: 90,
      rir_target: 2,
      sets: [],
      last_session: { on: "2026-11-03", sets: [{ reps: 8, weight_kg: 80, rir: 2 }] },
      best: { est_1rm: 100 },
      suggested_weight_kg: 82.5,
      suggestion_note: "Subir carga respecto a la sesión anterior",
    },
  ],
};

const mockAddedSet: LoggedSet = {
  id: "set-1",
  set_number: 1,
  reps: 8,
  weight_kg: 82.5,
  rir: 2,
  rpe: 8,
  is_warmup: false,
  completed_at: "2026-11-10T10:15:00Z",
  new_records: ["1RM estimado: 104 kg"],
};

describe("WorkoutRunner en móvil", () => {
  it("renderiza sesión de entrenamiento y permite registrar una serie", async () => {
    let currentLog = { ...mockWorkoutLog };
    const mockWorkoutLogFn = jest.fn(async () => currentLog);
    const mockAddSet = jest.fn(async () => {
      currentLog = {
        ...currentLog,
        exercises: [
          {
            ...currentLog.exercises[0],
            sets: [mockAddedSet],
          },
        ],
      };
      return mockAddedSet;
    });

    const fakeClient = {
      workoutLog: mockWorkoutLogFn,
      addSet: mockAddSet,
      exerciseAlternatives: jest.fn(async () => []),
    } as unknown as ApiClient;

    const onFinished = jest.fn();
    const onExit = jest.fn();

    render(
      <SessionProvider client={fakeClient}>
        <WorkoutRunner
          workoutId="w-1"
          onFinished={onFinished}
          onExit={onExit}
        />
      </SessionProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Torso A")).toBeTruthy();
      expect(screen.getByText("Press de banca")).toBeTruthy();
      expect(screen.getByText(/Subir carga respecto a la sesión anterior/)).toBeTruthy();
    });

    // Registrar serie
    const logBtn = screen.getByText("Registrar serie");
    await act(async () => {
      fireEvent.press(logBtn);
    });

    await waitFor(() => {
      expect(mockAddSet).toHaveBeenCalledWith("w-1", "el-1", expect.objectContaining({
        reps: 8, // autocompletado: las repeticiones de la misma serie en la sesión anterior
        weight_kg: 82.5,
        rir: 2,
        is_warmup: false,
      }));
    });
  });

  it("permite finalizar la sesión y muestra resumen con recomendaciones", async () => {
    const finishedLog: WorkoutLog = {
      ...mockWorkoutLog,
      status: "completed",
      finished_at: "2026-11-10T11:00:00Z",
      feeling: 5,
      new_records: ["Nuevo récord en Press de banca: 85 kg"],
      recommendations: [
        {
          id: "rec-1",
          member_id: "m-1",
          exercise_id: "ex-bench",
          exercise_name: "Press de banca",
          kind: "increase_load",
          message: "Aumentar peso en +2.5 kg la próxima sesión.",
          reasons: ["Completado rango superior con RIR >= 2"],
          confidence: "high",
          details: {},
          status: "pending",
          created_at: "2026-11-10T11:00:00Z",
        },
      ],
    };

    const fakeClient = {
      workoutLog: jest.fn(async () => mockWorkoutLog),
      finishWorkout: jest.fn(async () => finishedLog),
    } as unknown as ApiClient;

    const onFinished = jest.fn();
    const onExit = jest.fn();

    render(
      <SessionProvider client={fakeClient}>
        <WorkoutRunner
          workoutId="w-1"
          onFinished={onFinished}
          onExit={onExit}
        />
      </SessionProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Torso A")).toBeTruthy();
    });

    // Abrir modal terminar
    const finishTrigger = screen.getAllByText("Terminar")[0];
    fireEvent.press(finishTrigger);

    await waitFor(() => {
      expect(screen.getByText("¿Cómo te has sentido hoy?")).toBeTruthy();
    });

    // Guardar y terminar
    const submitFinish = screen.getByText("Guardar y finalizar");
    await act(async () => {
      fireEvent.press(submitFinish);
    });

    await waitFor(() => {
      expect(screen.getByText("¡Sesión completada!")).toBeTruthy();
      expect(screen.getByText("Nuevo récord en Press de banca: 85 kg")).toBeTruthy();
      expect(screen.getByText(/Aumentar peso en \+2\.5 kg/)).toBeTruthy();
      expect(onFinished).toHaveBeenCalledTimes(1);
    });
  });
});
