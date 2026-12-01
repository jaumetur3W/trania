import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { WorkoutRunner } from "../screens/WorkoutRunner";
import { ExerciseHelp } from "../screens/ExerciseHelp";
import { SessionProvider } from "../session";
import type { ApiClient, WorkoutLog } from "../api";

const ctx = { role: "main", sets: 4, reps_min: 6, reps_max: 10, rest_seconds: 150, rir_target: 2, justification: "Ejercicio principal de pecho." };

describe("«?» de un ejercicio (móvil)", () => {
  it("cada botón abre su respuesta, pulsarlo de nuevo la cierra y solo hay una abierta", () => {
    render(<ExerciseHelp name="Press de banca" ctx={ctx} />);
    expect(screen.queryByLabelText("¿Por qué este descanso?")).toBeNull();

    fireEvent.press(screen.getByLabelText("¿Por qué este descanso? (Press de banca)"));
    expect(screen.getByText(/Descansas 2 min 30 s entre series/)).toBeTruthy();

    fireEvent.press(screen.getByLabelText("¿Qué es el RIR? (Press de banca)"));
    expect(screen.queryByText(/Descansas 2 min 30 s/)).toBeNull();
    expect(screen.getByText(/RIR 2 = podrías hacer 2 más/)).toBeTruthy();

    fireEvent.press(screen.getByLabelText("¿Qué es el RIR? (Press de banca)"));
    expect(screen.queryByText(/RIR 2 = podrías hacer 2 más/)).toBeNull();
  });

  it("plegable: empieza como un solo «?», solo ofrece los temas pedidos y se puede ocultar", () => {
    render(<ExerciseHelp collapsible name="Remo" ctx={ctx} topics={["why", "rest"]} />);
    expect(screen.queryByLabelText("¿Qué es el RIR? (Remo)")).toBeNull();
    fireEvent.press(screen.getByLabelText("Ayuda sobre Remo"));
    expect(screen.getByLabelText("¿Por qué este descanso? (Remo)")).toBeTruthy();
    expect(screen.getByLabelText("¿Por qué este ejercicio y por qué ahora? (Remo)")).toBeTruthy();
    expect(screen.queryByLabelText("¿Qué es el RIR? (Remo)")).toBeNull();
    fireEvent.press(screen.getByLabelText("Ocultar la ayuda sobre Remo"));
    expect(screen.getByLabelText("Ayuda sobre Remo")).toBeTruthy();
  });

  it("en el entrenamiento recuerda la última vez y el «?» del peso la explica", async () => {
    const log = {
      id: "w-1", member_id: "m-1", session_id: "s-1", session_name: "Torso A", status: "in_progress", started_at: "2026-11-10T10:00:00Z", finished_at: null,
      feeling: null, notes: null, new_records: [], recommendations: [],
      exercises: [{
        id: "el-1", exercise_id: "ex-bench", exercise_name: "Press de banca", primary_muscle: "chest", substituted_for_exercise_id: null, position: 1,
        target_sets: 3, reps_min: 8, reps_max: 10, rest_seconds: 90, rir_target: 2, sets: [],
        last_session: { on: "2026-11-03", sets: [{ reps: 10, weight_kg: 80, rir: 2 }, { reps: 9, weight_kg: 80, rir: 2 }] },
        best: {}, suggested_weight_kg: 80, suggestion_note: null, role: "main", justification: "Ejercicio principal de pecho.",
      }],
    } as unknown as WorkoutLog;
    const client = { workoutLog: jest.fn(async () => log), exerciseAlternatives: jest.fn(async () => []) } as unknown as ApiClient;
    render(<SessionProvider client={client}><WorkoutRunner workoutId="w-1" onFinished={jest.fn()} onExit={jest.fn()} /></SessionProvider>);

    await waitFor(() => expect(screen.getByText(/Última vez \(3 nov\)/)).toBeTruthy());
    expect(screen.getByText(/80 kg × 10 · 80 kg × 9/)).toBeTruthy();
    fireEvent.press(screen.getByLabelText("¿Por qué este peso? (Press de banca)"));
    expect(screen.getByText(/La última vez \(3 de noviembre\) hiciste 80 kg × 10, 80 kg × 9/)).toBeTruthy();
  });
});
