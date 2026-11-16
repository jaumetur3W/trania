import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as Sharing from "expo-sharing";
import { BrandProvider, DEFAULT_BRAND } from "../brand";
import { MuscleHeatmap } from "../screens/MuscleHeatmap";
import { PlateCalculatorModal } from "../screens/PlateCalculatorModal";
import { SmartSwapModal } from "../screens/SmartSwapModal";
import { WorkoutSummaryView } from "../screens/WorkoutSummary";
import { SessionProvider } from "../session";
import type { ApiClient, ExerciseLog, WorkoutLog } from "../api";

const wrap = (api: Partial<ApiClient>, ui: React.ReactElement, brand = DEFAULT_BRAND) =>
  render(
    <SessionProvider client={api as ApiClient}>
      <BrandProvider initialBrand={brand}>{ui}</BrandProvider>
    </SessionProvider>
  );

const exerciseLog: ExerciseLog = {
  id: "el-1", exercise_id: "ex-machine", exercise_name: "Press de pecho en máquina", primary_muscle: "chest",
  substituted_for_exercise_id: null, position: 1, target_sets: 3, reps_min: 8, reps_max: 12, rest_seconds: 90, rir_target: 2,
  sets: [], last_session: null, best: {}, suggested_weight_kg: null, suggestion_note: null, equipment_issue: ["machine"],
};

describe("Smart Swap", () => {
  it("avisa de la incidencia, propone peso libre con su motivo y aplica la sustitución", async () => {
    const swapOptions = jest.fn(async () => ({
      exercise_log_id: "el-1", current_exercise_id: "ex-machine", current_exercise_name: "Press de pecho en máquina",
      equipment_incident: true, missing_equipment: ["machine"], out_of_service: ["Press pecho 1"], engine_version: "swap-1.0",
      options: [{ exercise_id: "ex-db", name: "Press inclinado con mancuernas", score: 125, same_pattern: true, same_primary: true,
        free_weight: true, equipment: ["dumbbell", "bench"], reasons: ["Peso libre: no depende de la máquina fuera de servicio."] }],
    }));
    const substituteExercise = jest.fn(async () => ({}));
    const onDone = jest.fn();
    wrap({ swapOptions, substituteExercise } as unknown as Partial<ApiClient>,
      <SmartSwapModal visible exerciseLog={exerciseLog} workoutId="w-1" onDone={onDone} onClose={jest.fn()} />);

    await waitFor(() => expect(screen.getByText(/Incidencia en el gimnasio: Press pecho 1/)).toBeTruthy());
    expect(screen.getByText(/Peso libre: no depende de la máquina/)).toBeTruthy();
    await act(async () => { fireEvent.press(screen.getByLabelText("Usar Press inclinado con mancuernas")); });
    expect(swapOptions).toHaveBeenCalledWith("el-1");
    expect(substituteExercise).toHaveBeenCalledWith("w-1", "el-1", "ex-db");
    expect(onDone).toHaveBeenCalled();
  });
});

describe("Calculadora de discos", () => {
  it("muestra los discos por lado del peso introducido", () => {
    wrap({}, <PlateCalculatorModal visible initialWeight={100} onClose={jest.fn()} />);
    expect(screen.getByLabelText("Discos por lado: 1 × 25 kg + 1 × 15 kg")).toBeTruthy();
    fireEvent.changeText(screen.getByDisplayValue("100"), "15");
    expect(screen.getByText(/al menos el de la barra/)).toBeTruthy();
  });
});

const finished: WorkoutLog = {
  id: "w-1", member_id: "m-1", session_id: null, session_name: "Entrenamiento libre", status: "completed",
  started_at: "2026-03-02T10:00:00Z", finished_at: "2026-03-02T10:58:20Z", feeling: 4, notes: null, exercises: [],
  recommendations: [], new_records: ["Press de banca · 1RM estimado"], source: "free", working_sets: 6, volume_kg: 2400, duration_seconds: 3500,
};

describe("Resumen post-entrenamiento", () => {
  it("muestra volumen, duración y PRs, y comparte la tarjeta con la marca del gimnasio", async () => {
    const brand = { ...DEFAULT_BRAND, is_active: true, brand_name: "Gym Fuerte", primary_color: "#112233" };
    wrap({}, <WorkoutSummaryView log={finished} onClose={jest.fn()} />, brand);
    expect(screen.getByText(/2.400 kg levantados|2400 kg levantados/)).toBeTruthy();
    expect(screen.getAllByText("58 min")).toHaveLength(2); // insignia + tarjeta
    expect(screen.getByText("1 PR")).toBeTruthy();
    expect(screen.getByText("Gym Fuerte")).toBeTruthy(); // branding del tenant en la tarjeta
    await act(async () => { fireEvent.press(screen.getByText("Compartir tarjeta")); });
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledWith("file:///tmp/card.png", expect.objectContaining({ mimeType: "image/png" })));
  });
});

describe("Mapa de calor muscular", () => {
  it("muestra series efectivas frente a planificadas con el nivel de cada músculo", async () => {
    const weeklyVolume = jest.fn(async () => ({
      member_id: "m-1", week_start: "2026-03-02", week_end: "2026-03-08", plan_name: "Torso/Pierna", mesocycle_week: 2, volume_factor: 1.05,
      total_effective_sets: 11.5, total_planned_sets: 20, engine_version: "analytics-1.0",
      muscles: [
        { muscle: "chest", label: "Pecho", effective_sets: 10, planned_sets: 10, ratio: 1, band: "on_target" },
        { muscle: "lats", label: "Dorsales", effective_sets: 1.5, planned_sets: 10, ratio: 0.15, band: "low" },
      ],
    }));
    wrap({ weeklyVolume } as unknown as Partial<ApiClient>, <MuscleHeatmap />);
    await waitFor(() => expect(screen.getByLabelText("Pecho: 10 de 10 series, En objetivo")).toBeTruthy());
    expect(screen.getByLabelText("Dorsales: 1.5 de 10 series, Muy por debajo")).toBeTruthy();
    expect(screen.getByText(/Semana 2 del mesociclo/)).toBeTruthy();
  });
});
