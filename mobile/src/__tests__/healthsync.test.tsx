import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import { addDays, dayKey, gramsOf, kcalOf, kgOf, lastByDay, meanByDay, mlOf, sleepHoursByDay, sumByDay } from "../lib/health/aggregate";
import { BATCH, chunk, lastSyncStore, syncHealth, type HealthApi } from "../lib/health/sync";
import type { DailySample, HealthProvider } from "../lib/health/types";
import { HealthSyncCard, NutritionCard } from "../screens/HealthSync";
import { SessionProvider } from "../session";
import type { ApiClient, NutritionSummary } from "../api";

const sample = (kind: DailySample["kind"], day: string, value: number): DailySample => ({ kind, day, value, source: "healthkit" });

describe("agregación diaria", () => {
  it("usa el día LOCAL, no UTC", () => {
    expect(dayKey(new Date(2026, 10, 24, 23, 50))).toBe("2026-11-24");
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("suma, media y última lectura por día", () => {
    const a = new Date(2026, 10, 24, 8).toISOString(), b = new Date(2026, 10, 24, 20).toISOString();
    expect(sumByDay([{ at: a, v: 2 }, { at: b, v: 3 }]).get("2026-11-24")).toBe(5);
    expect(meanByDay([{ at: a, v: 50 }, { at: b, v: 60 }]).get("2026-11-24")).toBe(55);
    expect(lastByDay([{ at: b, v: 81 }, { at: a, v: 82 }]).get("2026-11-24")).toBe(81); // manda la más reciente
  });
  it("el sueño cuenta para el día de despertar y no duplica solapes de reloj y móvil", () => {
    const night = sleepHoursByDay([
      { start: new Date(2026, 10, 23, 23, 0), end: new Date(2026, 10, 24, 7, 0) }, // reloj: 8 h
      { start: new Date(2026, 10, 23, 23, 30), end: new Date(2026, 10, 24, 6, 30) }, // móvil: dentro del anterior
    ]);
    expect([...night.keys()]).toEqual(["2026-11-24"]);
    expect(night.get("2026-11-24")).toBeCloseTo(8, 5);
  });
  it("convierte unidades de Health Connect", () => {
    expect(kgOf({ value: 176.4, unit: "pounds" })).toBeCloseTo(80.0, 1);
    expect(gramsOf({ value: 0.2, unit: "kilograms" })).toBe(200);
    expect(kcalOf({ value: 8368, unit: "kilojoules" })).toBeCloseTo(2000, -1);
    expect(mlOf({ value: 1.5, unit: "liters" })).toBe(1500);
    expect(kgOf({ value: 1, unit: "stones" })).toBeNull();
    expect(kgOf(undefined)).toBeNull();
  });
});

function fakeProvider(over: Partial<HealthProvider> = {}, data: DailySample[] = [sample("weight_kg", "2026-11-24", 80)]): HealthProvider & { reads: string[] } {
  const reads: string[] = [];
  return {
    id: "healthkit", reads,
    available: async () => true,
    requestAccess: async () => true,
    read: async (_c, since) => { reads.push(since); return data; },
    ...over,
  };
}
const fakeApi = (granted: string[] = ["body"], ingest?: jest.Mock): HealthApi & { ingestHealth: jest.Mock } => ({
  healthConsents: async () => ["body", "recovery", "activity", "nutrition"].map((category) => ({ category: category as never, granted: granted.includes(category) })),
  ingestHealth: ingest ?? jest.fn(async (s: DailySample[]) => ({ saved: s.length, skipped_no_consent: 0, skipped_out_of_range: 0, applied_to_measurements: 0 })),
});

describe("syncHealth", () => {
  beforeEach(async () => { await lastSyncStore.clear(); });
  it("sin proveedor o sin librería devuelve 'unavailable'", async () => {
    expect((await syncHealth(fakeApi(), null)).status).toBe("unavailable");
    expect((await syncHealth(fakeApi(), fakeProvider({ available: async () => false }))).status).toBe("unavailable");
  });
  it("sin consentimiento en TranIA no pide permisos ni lee nada", async () => {
    const p = fakeProvider(); const spy = jest.spyOn(p, "requestAccess");
    expect((await syncHealth(fakeApi([]), p)).status).toBe("no_consent");
    expect(spy).not.toHaveBeenCalled(); expect(p.reads).toEqual([]);
  });
  it("si el sistema deniega el permiso no envía nada", async () => {
    const api = fakeApi();
    expect((await syncHealth(api, fakeProvider({ requestAccess: async () => false }))).status).toBe("denied");
    expect(api.ingestHealth).not.toHaveBeenCalled();
  });
  it("primera sync lee 30 días, la segunda solo desde ayer (solape) y guarda el marcador", async () => {
    const p = fakeProvider(); const now = new Date(2026, 10, 24, 12);
    const r = await syncHealth(fakeApi(), p, now);
    expect(r).toMatchObject({ status: "ok", read: 1, saved: 1 });
    expect(p.reads[0]).toBe("2026-10-25");
    await syncHealth(fakeApi(), p, new Date(2026, 10, 26, 12));
    expect(p.reads[1]).toBe("2026-11-23");
  });
  it("envía en lotes del tamaño que admite el backend", async () => {
    expect(chunk(Array.from({ length: BATCH * 2 + 1 }, (_, i) => i)).map((c) => c.length)).toEqual([BATCH, BATCH, 1]);
    const many = Array.from({ length: BATCH + 5 }, (_, i) => sample("steps", addDays("2026-01-01", i % 300), i));
    const api = fakeApi(["activity"]);
    const r = await syncHealth(api, fakeProvider({}, many));
    expect(api.ingestHealth).toHaveBeenCalledTimes(2);
    expect(r.saved).toBe(BATCH + 5);
  });
  it("si un lote falla NO avanza el marcador (se reintenta todo, es idempotente)", async () => {
    const bad = fakeApi(["body"], jest.fn(async () => { throw new Error("red caída"); }));
    const r = await syncHealth(bad, fakeProvider());
    expect(r).toMatchObject({ status: "error", message: "red caída" });
    expect(await SecureStore.getItemAsync("trania.health.lastSync")).toBeNull();
  });
});

const summary: NutritionSummary = {
  target: { calories: 2000, protein_g: 150, carbs_g: null, fat_g: null }, days: [], days_logged: 4, avg_calories: 1500, avg_protein_g: 90,
  calorie_adherence_pct: 75, protein_adherence_pct: 60, notes: ["Tu ingesta media de calorías está por debajo de tu objetivo."], disclaimer: "Orientativo.",
};

describe("pantalla de sincronización", () => {
  it("la tarjeta de nutrición explica el estado vacío y muestra adherencia", () => {
    const { rerender } = render(<NutritionCard data={{ ...summary, days_logged: 0, days: [] }} />);
    expect(screen.getByText(/Aún no hay datos de dieta/)).toBeTruthy();
    rerender(<NutritionCard data={summary} />);
    expect(screen.getByText(/4 días registrados/)).toBeTruthy();
    expect(screen.getByText(/por debajo de tu objetivo/)).toBeTruthy();
  });

  it("activar una categoría concede el consentimiento y sincroniza;", async () => {
    const calls: string[] = [];
    const api = {
      healthConsents: jest.fn(async () => [{ category: "body", granted: false }, { category: "recovery", granted: false }, { category: "activity", granted: false }, { category: "nutrition", granted: false }]),
      grantHealthConsent: jest.fn(async (c: string) => { calls.push(`grant:${c}`); return { category: c, granted: true }; }),
      revokeHealthConsent: jest.fn(async () => undefined),
      ingestHealth: jest.fn(async (s: DailySample[]) => ({ saved: s.length, skipped_no_consent: 0, skipped_out_of_range: 0, applied_to_measurements: 0 })),
      nutrition: jest.fn(async () => null),
    } as unknown as ApiClient;
    render(<SessionProvider client={api}><HealthSyncCard provider={fakeProvider()} /></SessionProvider>);
    const btn = await screen.findByLabelText("Activar Composición corporal");
    fireEvent.press(btn);
    await waitFor(() => expect(calls).toEqual(["grant:body"]));
  });
});
