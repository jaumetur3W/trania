import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ExerciseIllustration, ExerciseTile, exerciseImageUrl, hasIllustration } from "./ExerciseImage";

describe("ilustraciones de ejercicio", () => {
  it("sirve las imágenes desde el propio backend, con miniatura", () => {
    expect(exerciseImageUrl("bench-press", "peak")).toMatch(/\/exercise-media\/bench-press-peak\.webp$/);
    expect(exerciseImageUrl("bench-press", "peak", true)).toMatch(/\/exercise-media\/bench-press-peak-t\.webp$/);
    expect(hasIllustration({ repdb_id: null, image_poses: [] })).toBe(false);
    expect(hasIllustration({ repdb_id: "plank", image_poses: ["main"] })).toBe(true);
  });

  it("la miniatura usa la pose final, carga en diferido y sin ilustración pinta el fallback", () => {
    const { container, rerender } = render(<ExerciseTile ex={{ repdb_id: "pull-up", image_poses: ["start", "peak"] }} />);
    const img = container.querySelector("img")!;
    expect(img.getAttribute("src")).toMatch(/pull-up-peak-t\.webp$/);
    expect(img).toHaveAttribute("loading", "lazy");
    rerender(<ExerciseTile ex={{ repdb_id: null, image_poses: [] }} fallback={<span>sin imagen</span>} />);
    expect(screen.getByText("sin imagen")).toBeInTheDocument();
  });

  it("la ilustración grande muestra inicio y final con texto alternativo en español", () => {
    render(<ExerciseIllustration ex={{ repdb_id: "squat", image_poses: ["start", "peak"] }} name="Sentadilla" />);
    expect(screen.getByAltText("Sentadilla: posición inicial")).toBeInTheDocument();
    expect(screen.getByAltText("Sentadilla: posición final")).toBeInTheDocument();
    expect(screen.getByText("Inicio")).toBeInTheDocument();
  });
});

describe("créditos", () => {
  it("muestran la atribución exigida por la licencia de RepDB", async () => {
    const { default: Credits } = await import("../pages/legal/Credits");
    const { MemoryRouter } = await import("react-router-dom");
    render(<MemoryRouter><Credits /></MemoryRouter>);
    expect(screen.getByRole("link", { name: "RepDB (repdb.co)" })).toHaveAttribute("href", "https://repdb.co");
    expect(document.body.textContent).toContain("Exercise data by RepDB (repdb.co)");
  });
});
