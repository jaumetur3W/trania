import { fireEvent, render } from "@testing-library/react-native";
import { ExerciseSteps, ExerciseTile, exerciseImageUrl, hasIllustration } from "../exercises/ExerciseImage";
import { CREDITS_LINK, REPDB_ATTRIBUTION } from "../lib/legal";

describe("ilustraciones de ejercicio", () => {
  test("las URLs apuntan a nuestro backend y la miniatura usa la pose final", () => {
    expect(exerciseImageUrl("bench-press", "peak", true)).toMatch(/\/exercise-media\/bench-press-peak-t\.webp$/);
    expect(hasIllustration({ repdb_id: null, image_poses: [] })).toBe(false);
    const { UNSAFE_getByType, rerender, toJSON } = render(<ExerciseTile ex={{ repdb_id: "pull-up", image_poses: ["start", "peak"] }} />);
    const { Image } = require("react-native");
    expect(UNSAFE_getByType(Image).props.source.uri).toMatch(/pull-up-peak-t\.webp$/);
    rerender(<ExerciseTile ex={{ repdb_id: null, image_poses: [] }} />);
    expect(toJSON()).toBeNull();
  });

  test("los pasos en español se despliegan bajo «Cómo se hace»", () => {
    const { getByText, queryByText } = render(<ExerciseSteps instructions={["Apoya las manos."]} tips={["Cuerpo recto."]} />);
    expect(queryByText(/Apoya las manos/)).toBeNull();
    fireEvent.press(getByText("Cómo se hace"));
    expect(getByText("1. Apoya las manos.")).toBeTruthy();
    expect(getByText("• Cuerpo recto.")).toBeTruthy();
  });

  test("la atribución a RepDB está disponible en créditos", () => {
    expect(REPDB_ATTRIBUTION).toBe("Exercise data by RepDB (repdb.co)");
    expect(CREDITS_LINK.path).toBe("/creditos");
  });
});
