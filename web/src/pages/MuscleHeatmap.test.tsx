import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MuscleHeatmap } from "./Progress";

const volume = {
  member_id: "m1", week_start: "2026-03-02", week_end: "2026-03-08", plan_name: "Torso/Pierna", mesocycle_week: 2,
  volume_factor: 1.05, total_effective_sets: 11.5, total_planned_sets: 20, engine_version: "analytics-1.0",
  muscles: [
    { muscle: "chest", label: "Pecho", effective_sets: 10, planned_sets: 10, ratio: 1, band: "on_target" },
    { muscle: "lats", label: "Dorsales", effective_sets: 1.5, planned_sets: 10, ratio: 0.15, band: "low" },
  ],
};

afterEach(() => vi.restoreAllMocks());

describe("Mapa de calor muscular", () => {
  it("muestra series efectivas frente a planificadas y el nivel de cada músculo", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(volume), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<MuscleHeatmap base="/members/m1" />);
    await waitFor(() => expect(screen.getByText("Pecho")).toBeInTheDocument());
    expect(screen.getByLabelText(/Pecho: 10 de 10 series, En objetivo/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Dorsales: 1.5 de 10 series, Muy por debajo/)).toBeInTheDocument();
    expect(screen.getByText(/semana 2 del mesociclo/)).toBeInTheDocument();
    expect(String((fetchMock.mock.calls as unknown[][])[0][0])).toContain("/members/m1/volume/weekly");
  });
});
