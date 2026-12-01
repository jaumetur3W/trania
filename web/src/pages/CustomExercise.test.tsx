import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomExerciseForm } from "./CustomExercise";
import { ExerciseProposals } from "./ExerciseProposals";

const json = (b: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } }));
function mockApi(get: unknown = []) {
  const calls: { url: string; body: any }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
    if ((init?.method ?? "GET") === "GET") return json(get);
    calls.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return json({ id: "e9", name: "Curl araña", reps_min: 8, reps_max: 12 }, 201);
  });
  return calls;
}
afterEach(() => vi.restoreAllMocks());

describe("ejercicios propios", () => {
  it("no deja crear hasta completar la ficha, avisa de la revisión y envía los datos", async () => {
    const calls = mockApi();
    const onCreated = vi.fn();
    render(<CustomExerciseForm initialName="Curl araña" onCreated={onCreated} onCancel={() => {}} />);
    expect(screen.getByText(/ampliar el catálogo general/)).toBeInTheDocument();
    const create = screen.getByRole("button", { name: "Crear y añadir" });
    expect(create).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText("Músculo principal"), "biceps");
    await userEvent.selectOptions(screen.getByLabelText("Tipo"), "isolation");
    await userEvent.click(screen.getByRole("button", { name: "Mancuernas" }));
    await userEvent.click(create);
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ id: "e9" })));
    expect(calls[0].url).toContain("/me/exercises");
    expect(calls[0].body).toEqual({ name: "Curl araña", primary_muscle: "biceps", exercise_type: "isolation", equipment: ["dumbbell"], description: null });
  });

  it("para publicar una propuesta hay que clasificarla y confirmar las articulaciones", async () => {
    const calls = mockApi([{ id: "p1", name: "Curl araña", description: null, primary_muscle: "biceps", equipment: ["dumbbell"], exercise_type: "isolation", created_at: "2026-11-30T10:00:00Z", same_name_count: 3 }]);
    render(<ExerciseProposals />);
    expect(await screen.findByText(/propuesto 3 veces/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Revisar Curl araña" }));
    const publish = screen.getByRole("button", { name: "Publicar en el catálogo" });
    await userEvent.selectOptions(screen.getByLabelText("Patrón de movimiento"), "elbow_flexion");
    await userEvent.selectOptions(screen.getByLabelText("Dificultad"), "2");
    expect(publish).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(publish);
    await waitFor(() => expect(calls[0]?.url).toContain("/platform/exercise-proposals/p1/approve"));
    expect(calls[0].body).toMatchObject({ movement_pattern: "elbow_flexion", difficulty: 2, joint_stress: [], rest_seconds: 90 });
  });
});
