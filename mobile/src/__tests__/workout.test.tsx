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

    // Registrar la serie 1 con su ✓ (los valores vienen precargados de la última vez)
    expect(screen.getAllByLabelText(/serie \d pendiente/)).toHaveLength(3);
    await act(async () => {
      fireEvent.press(screen.getByLabelText("Registrar serie 1"));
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

  /** Cliente simulado con series que se guardan, corrigen y borran como en el backend. */
  function runnerClient(hint: LoggedSet["next_load_hint"] = null) {
    let sets: LoggedSet[] = [];
    const log = () => ({ ...mockWorkoutLog, exercises: [{ ...mockWorkoutLog.exercises[0], sets }] });
    const client = {
      workoutLog: jest.fn(async () => log()),
      addSet: jest.fn(async (_w: string, _e: string, body: { reps: number; weight_kg: number; rir?: number | null; is_warmup?: boolean }) => {
        const s = { id: `set-${sets.length + 1}`, set_number: sets.length + 1, rpe: null, completed_at: "2026-11-10T10:15:00Z", new_records: [], rir: body.rir ?? null, reps: body.reps, weight_kg: body.weight_kg, is_warmup: Boolean(body.is_warmup) } as LoggedSet;
        sets = [...sets, s];
        return { ...s, next_load_hint: hint };
      }),
      updateSet: jest.fn(async (_w: string, id: string, patch: Partial<LoggedSet>) => {
        sets = sets.map((s) => (s.id === id ? { ...s, ...patch } : s));
        return sets.find((s) => s.id === id)!;
      }),
      deleteSet: jest.fn(async (_w: string, id: string) => { sets = sets.filter((s) => s.id !== id); }),
      exerciseAlternatives: jest.fn(async () => []),
    };
    return client as typeof client & ApiClient;
  }
  const mountRunner = (client: ApiClient) =>
    render(
      <SessionProvider client={client}>
        <WorkoutRunner workoutId="w-1" onFinished={jest.fn()} onExit={jest.fn()} />
      </SessionProvider>
    );

  it("el ✓ de una serie hecha la deshace y vuelve a quedar pendiente", async () => {
    const client = runnerClient();
    mountRunner(client);
    await screen.findByText("Press de banca");
    await act(async () => { fireEvent.press(screen.getByLabelText("Registrar serie 1")); });
    await act(async () => { fireEvent.press(await screen.findByLabelText("Deshacer serie 1")); });
    await waitFor(() => expect(client.deleteSet).toHaveBeenCalledWith("w-1", "set-1"));
    expect(await screen.findByLabelText("serie 1 pendiente")).toBeTruthy();
  });

  it("lo escrito en una serie hecha se corrige al salir del campo", async () => {
    const client = runnerClient();
    mountRunner(client);
    await screen.findByText("Press de banca");
    await act(async () => { fireEvent.press(screen.getByLabelText("Registrar serie 1")); });
    await screen.findByLabelText("serie 1 hecha");
    const reps = screen.getAllByLabelText("Repeticiones serie 1")[0];
    fireEvent.changeText(reps, "9");
    await act(async () => { fireEvent(reps, "blur"); });
    await waitFor(() => expect(client.updateSet).toHaveBeenCalledWith("w-1", "set-1", expect.objectContaining({ reps: 9 })));
  });

  it("añade series extra y un calentamiento que se registra sin RIR", async () => {
    const client = runnerClient();
    mountRunner(client);
    await screen.findByText("Press de banca");
    fireEvent.press(screen.getByLabelText("Añadir serie"));
    expect(screen.getAllByLabelText(/serie \d pendiente/)).toHaveLength(4);
    fireEvent.press(screen.getByLabelText("Añadir calentamiento"));
    fireEvent.changeText(screen.getByLabelText("Peso calentamiento"), "20");
    await act(async () => { fireEvent.press(screen.getByLabelText("Registrar calentamiento")); });
    await waitFor(() => expect(client.addSet).toHaveBeenCalledWith("w-1", "el-1", expect.objectContaining({ weight_kg: 20, rir: null, is_warmup: true })));
    expect(await screen.findByLabelText("calentamiento hecho")).toBeTruthy();
  });

  it("no registra valores inválidos y lo explica", async () => {
    const client = runnerClient();
    mountRunner(client);
    await screen.findByText("Press de banca");
    fireEvent.changeText(screen.getByLabelText("Repeticiones serie 1"), "");
    await act(async () => { fireEvent.press(screen.getByLabelText("Registrar serie 1")); });
    expect(await screen.findByText(/Revisa los valores/)).toBeTruthy();
    expect(client.addSet).not.toHaveBeenCalled();
  });

  it("al llegar al objetivo ofrece subir el peso: «Subir a…» cambia las series siguientes", async () => {
    const client = runnerClient({ from_kg: 82.5, to_kg: 85, reps_min: 8, reps_max: 10, message: "Has llegado a 10 repeticiones: prueba 85 kg en la siguiente serie y vuelve a 8–10." });
    mountRunner(client);
    await screen.findByText("Press de banca");
    await act(async () => { fireEvent.press(screen.getByLabelText("Registrar serie 1")); });
    expect(await screen.findByText(/¡Objetivo alcanzado!/)).toBeTruthy();
    expect(screen.getByLabelText("Peso serie 2").props.value).toBe("82.5");            // nada cambia solo
    await act(async () => { fireEvent.press(screen.getByText("Subir a 85 kg")); });
    expect(screen.queryByText(/¡Objetivo alcanzado!/)).toBeNull();
    expect(screen.getByLabelText("Peso serie 2").props.value).toBe("85");
    expect(screen.getByLabelText("Repeticiones serie 2").props.value).toBe("8");        // vuelve al principio del rango
    expect(screen.getByText(/Las próximas series están a 85 kg/)).toBeTruthy();
  });

  it("«Ahora no» descarta la pista y deja los valores como estaban", async () => {
    const client = runnerClient({ from_kg: 82.5, to_kg: 85, reps_min: 8, reps_max: 10, message: "Has llegado a 10 repeticiones: prueba 85 kg." });
    mountRunner(client);
    await screen.findByText("Press de banca");
    await act(async () => { fireEvent.press(screen.getByLabelText("Registrar serie 1")); });
    await act(async () => { fireEvent.press(await screen.findByText("Ahora no")); });
    expect(screen.queryByText(/¡Objetivo alcanzado!/)).toBeNull();
    expect(screen.getByLabelText("Peso serie 2").props.value).toBe("82.5");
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
