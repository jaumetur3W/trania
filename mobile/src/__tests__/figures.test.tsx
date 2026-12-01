import { render } from "@testing-library/react-native";
import { ExerciseFigure } from "../figures/ExerciseFigure";
import { ARCHETYPES, archetypeKey, figureFrames } from "../figures/figures";

const PATTERNS = ["squat", "horizontal_push", "vertical_push", "horizontal_pull", "elbow_flexion", "elbow_extension", "vertical_pull", "hinge", "hip_extension", "plantar_flexion", "fly",
  "shoulder_horizontal_abduction", "shoulder_abduction", "lunge", "knee_flexion", "trunk_stability", "trunk_flexion", "shoulder_extension", "knee_extension"];

describe("muñecos de ejercicio", () => {
  test("cada patrón del catálogo tiene figura y un slug conocido manda sobre el patrón", () => {
    for (const p of PATTERNS) expect(archetypeKey(null, p)).not.toBeNull();
    expect(archetypeKey("barbell-bench-press", "squat")).toBe("benchPress");
    expect(archetypeKey("ejercicio-inventado", "movimiento-raro")).toBeNull();
  });

  test("las dos poses de cada plantilla tienen las mismas formas en el mismo orden", () => {
    for (const k of ARCHETYPES) {
      const f = figureFrames(k, "chest");
      expect(f).not.toBeNull();
      expect(f![0].map((s) => s.t)).toEqual(f![1].map((s) => s.t));
    }
  });

  test("el componente dibuja la figura con su etiqueta y no pinta nada sin figura", () => {
    const { getByLabelText, toJSON, rerender } = render(<ExerciseFigure slug="barbell-bench-press" label="Cómo se hace el press" />);
    expect(getByLabelText("Cómo se hace el press")).toBeTruthy();
    rerender(<ExerciseFigure slug="x" pattern="raro" />);
    expect(toJSON()).toBeNull();
  });
});
