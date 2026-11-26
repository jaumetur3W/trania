import { readFileSync } from "fs";
import { resolve } from "path";
import { JOINTS, MUSCLE_LABEL, PATTERN, humanize, label } from "../lib/labels";

const catalog: { primary: string; secondary: string[]; pattern: string; joint_stress: string[] }[] =
  JSON.parse(readFileSync(resolve(__dirname, "../../../engines/trania_engines/data/exercises.json"), "utf-8")).exercises;

describe("etiquetas: nunca se enseña un identificador interno", () => {
  it("todo músculo, patrón y articulación del catálogo tiene etiqueta en castellano", () => {
    for (const e of catalog) {
      expect(MUSCLE_LABEL[e.primary]).toBeTruthy();
      expect(PATTERN[e.pattern]).toBeTruthy();
      for (const m of e.secondary) expect(MUSCLE_LABEL[m]).toBeTruthy();
      for (const j of e.joint_stress) expect(JOINTS[j]).toBeTruthy();
    }
  });

  it("lower_back se muestra como «Zona lumbar» y un identificador desconocido se limpia", () => {
    expect(label(MUSCLE_LABEL, "lower_back")).toBe("Zona lumbar");
    expect(label(PATTERN, "horizontal_push")).toBe("Empuje horizontal");
    expect(label(MUSCLE_LABEL, "some_new_muscle")).toBe("some new muscle");
    expect(label(MUSCLE_LABEL, undefined)).toBe("");
    expect(humanize("hip-thrust")).toBe("hip thrust");
  });
});
