import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ExerciseFigure } from "./ExerciseFigure";
import { ARCHETYPES, archetypeKey, figureFrames } from "./figures";

// Los 19 patrones de movimiento del catálogo de TranIA
const PATTERNS = ["squat", "horizontal_push", "vertical_push", "horizontal_pull", "elbow_flexion", "elbow_extension", "vertical_pull", "hinge", "hip_extension", "plantar_flexion", "fly",
  "shoulder_horizontal_abduction", "shoulder_abduction", "lunge", "knee_flexion", "trunk_stability", "trunk_flexion", "shoulder_extension", "knee_extension"];

describe("muñecos de ejercicio", () => {
  it("cada patrón del catálogo tiene figura, y un slug conocido manda sobre el patrón", () => {
    for (const p of PATTERNS) expect(archetypeKey(null, p), p).not.toBeNull();
    expect(archetypeKey("barbell-bench-press", "squat")).toBe("benchPress");
    expect(archetypeKey("ejercicio-inventado", "squat")).toBe("squat");
    expect(archetypeKey("ejercicio-inventado", "movimiento-raro")).toBeNull();
  });

  it("las dos poses tienen las mismas formas en el mismo orden (para poder animarlas) y coordenadas válidas", () => {
    for (const k of ARCHETYPES) {
      const f = figureFrames(k, "chest");
      expect(f, k).not.toBeNull();
      const [a, b] = f!;
      expect(a.map((s) => s.t), k).toEqual(b.map((s) => s.t));
      for (const s of [...a, ...b]) {
        const pts = s.t === "p" ? s.pts : [s.c];
        for (const [x, y] of pts) { expect(Number.isFinite(x) && Number.isFinite(y), k).toBe(true); expect(x, k).toBeGreaterThan(-5); expect(x, k).toBeLessThan(205); expect(y, k).toBeGreaterThan(-5); expect(y, k).toBeLessThan(155); }
      }
    }
  });

  it("el componente anima entre las dos poses y no pinta nada si el ejercicio no tiene figura", () => {
    const { container, rerender } = render(<ExerciseFigure slug="barbell-bench-press" label="Cómo se hace el press" />);
    expect(screen.getByRole("img", { name: "Cómo se hace el press" })).toBeInTheDocument();
    expect(container.querySelectorAll("animate").length).toBeGreaterThan(0);
    rerender(<ExerciseFigure slug="x" pattern="raro" />);
    expect(container.querySelector("svg")).toBeNull();
  });
});
