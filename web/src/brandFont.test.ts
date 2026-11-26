import { describe, expect, it } from "vitest";
import { DEFAULT_BRAND, applyBrandToCssVars } from "./brand";

const heading = () => document.documentElement.style.getPropertyValue("--font-heading");
const apply = (font_family?: "archivo" | "space_grotesk" | "inter" | "system") =>
  applyBrandToCssVars({ ...DEFAULT_BRAND, extra_settings: font_family ? { font_family } : {} });

describe("tipografía de cabecera", () => {
  it("por defecto es Archivo, gruesa y sin serifa; el valor antiguo «space_grotesk» también", () => {
    apply();
    expect(heading()).toContain("Archivo Variable");
    apply("archivo");
    expect(heading()).toContain("Archivo Variable");
    apply("space_grotesk");
    expect(heading()).toContain("Archivo Variable");
    expect(heading()).toContain("sans-serif");
  });

  it("cada gimnasio puede elegir Inter o la del sistema", () => {
    apply("inter");
    expect(heading()).toContain("Inter Variable");
    apply("system");
    expect(heading()).toContain("system-ui");
  });
});
