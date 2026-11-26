import { describe, expect, it } from "vitest";
import catalogRaw from "../../../engines/trania_engines/data/exercises.json?raw";
import { JOINTS, MUSCLE_LABEL, PATTERN, humanize, label } from "./labels";

const catalog: { primary: string; secondary: string[]; pattern: string; joint_stress: string[] }[] =
  JSON.parse(catalogRaw).exercises;

describe("etiquetas: nunca se enseña un identificador interno", () => {
  it("todo músculo, patrón y articulación del catálogo tiene etiqueta en castellano", () => {
    for (const e of catalog) {
      expect(MUSCLE_LABEL[e.primary], e.primary).toBeTruthy();
      expect(PATTERN[e.pattern], e.pattern).toBeTruthy();
      for (const m of e.secondary) expect(MUSCLE_LABEL[m], m).toBeTruthy();
      for (const j of e.joint_stress) expect(JOINTS[j], j).toBeTruthy();
    }
  });

  it("lower_back se muestra como «Zona lumbar» y un identificador desconocido se limpia", () => {
    expect(label(MUSCLE_LABEL, "lower_back")).toBe("Zona lumbar");
    expect(label(JOINTS, "lower_back")).toBe("Zona lumbar");
    expect(label(PATTERN, "horizontal_push")).toBe("Empuje horizontal");
    expect(label(MUSCLE_LABEL, "some_new_muscle")).toBe("some new muscle");
    expect(label(MUSCLE_LABEL, null)).toBe("");
    expect(humanize("hip-thrust")).toBe("hip thrust");
  });
});
