import { afterEach, describe, expect, it, vi } from "vitest";
import { countVisit, shouldCountVisit, type VisitEnv } from "./visit";

const ok: VisitEnv = { prod: true, surface: "all", doNotTrack: null, globalPrivacyControl: undefined };

describe("medición anónima de visitas", () => {
  afterEach(() => vi.restoreAllMocks());

  it("cuenta en producción, en la web de clientes y en la superficie «all»", () => {
    expect(shouldCountVisit(ok)).toBe(true);
    expect(shouldCountVisit({ ...ok, surface: "app" })).toBe(true);
  });

  it("no cuenta en desarrollo ni en el panel de administración", () => {
    expect(shouldCountVisit({ ...ok, prod: false })).toBe(false);
    expect(shouldCountVisit({ ...ok, surface: "admin" })).toBe(false);
  });

  it("respeta «No rastrear» y Global Privacy Control", () => {
    expect(shouldCountVisit({ ...ok, doNotTrack: "1" })).toBe(false);
    expect(shouldCountVisit({ ...ok, globalPrivacyControl: true })).toBe(false);
    expect(shouldCountVisit({ ...ok, doNotTrack: "0" })).toBe(true);
  });

  it("en las pruebas (no es producción) no hace ninguna petición", () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
    countVisit();
    expect(spy).not.toHaveBeenCalled();
  });

  it("no guarda nada en el dispositivo", () => {
    const set = vi.spyOn(Storage.prototype, "setItem");
    countVisit();
    expect(set).not.toHaveBeenCalled();
    expect(document.cookie).toBe("");
  });
});
