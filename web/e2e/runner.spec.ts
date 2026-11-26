import { expect, test } from "@playwright/test";
import { API, apiToken, login } from "./helpers";

// Navegador real + backend real: tabla de series (estilo Hevy) y sugerencia de subir peso al llegar al objetivo.

const PASSWORD = "clave-larga-segura-1";
const PROFILE = {
  goal: "hypertrophy", experience_level: "intermediate", days_per_week: 3, session_minutes: 60,
  equipment: ["barbell", "dumbbell", "machine", "cable", "bench", "rack", "bodyweight"],
  limitations: [], limitations_note: null, height_cm: null, weight_kg: null, sports_history: null, health_data_consent: true,
};

test("al llegar al objetivo de repeticiones se sugiere más peso y se aplica a las series siguientes", async ({ page, request }) => {
  const who = { email: `e2e-runner-${Date.now()}@example.com`, password: PASSWORD };
  expect((await request.post(`${API}/auth/register`, { data: { ...who, first_name: "Ana", last_name: "Runner", account_type: "independent" } })).status()).toBe(201);
  const h = { Authorization: `Bearer ${await apiToken(request, who)}` };
  expect((await request.put(`${API}/me/sport-profile`, { data: PROFILE, headers: h })).ok()).toBeTruthy();
  const plan = await (await request.post(`${API}/me/workout-plans/generate`, { headers: h })).json();
  const log = await (await request.post(`${API}/me/workouts/start`, { data: { session_id: plan.sessions[0].id }, headers: h })).json();

  // un ejercicio con carga externa (en los de peso corporal no se «sube peso»)
  let target: { exercise_name: string; reps_min: number; reps_max: number } | null = null;
  for (const el of log.exercises) {
    const ex = await (await request.get(`${API}/exercises/${el.exercise_id}`, { headers: h })).json();
    if (JSON.stringify(ex.equipment) !== JSON.stringify(["bodyweight"])) { target = el; break; }
  }
  expect(target).not.toBeNull();

  await login(page, who);
  await page.goto(`/training/session/${log.id}`);
  const card = page.locator(".card", { has: page.getByRole("heading", { name: target!.exercise_name, exact: true }) });

  // La tabla trae una fila pendiente por serie objetivo
  await expect(card.getByRole("group", { name: /serie 1 pendiente/ })).toBeVisible();

  // Serie 1: llega al tope del rango con 100 kg
  await card.getByLabel("Peso serie 1").fill("100");
  await card.getByLabel("Repeticiones serie 1").fill(String(target!.reps_max));
  await card.getByRole("button", { name: "Registrar serie 1" }).click();
  await expect(card.getByRole("group", { name: "serie 1 hecha" })).toBeVisible();
  await expect(card.getByText("¡Objetivo alcanzado!")).toBeVisible();
  await expect(card.getByLabel("Peso serie 2")).toHaveValue("100");            // la sugerencia no cambia nada sola

  // Aceptar: las series siguientes pasan al peso nuevo y vuelven al principio del rango
  await card.getByRole("button", { name: /^Subir a / }).click();
  await expect(card.getByText("¡Objetivo alcanzado!")).toHaveCount(0);
  const newWeight = Number(await card.getByLabel("Peso serie 2").inputValue());
  expect(newWeight).toBeGreaterThan(100);
  await expect(card.getByLabel("Repeticiones serie 2")).toHaveValue(String(target!.reps_min));

  // Registrar la serie 2 con ese peso queda guardado en el servidor
  await card.getByRole("button", { name: "Registrar serie 2" }).click();
  await expect(card.getByRole("group", { name: "serie 2 hecha" })).toBeVisible();
  const saved = await (await request.get(`${API}/me/workouts/${log.id}`, { headers: h })).json();
  const sets = saved.exercises.find((e: { exercise_name: string }) => e.exercise_name === target!.exercise_name).sets;
  expect(sets.map((s: { weight_kg: number }) => s.weight_kg)).toEqual([100, newWeight]);

  // El ✓ de una serie hecha la deshace
  await card.getByRole("button", { name: "Deshacer serie 2" }).click();
  await expect(card.getByRole("group", { name: "serie 2 pendiente" })).toBeVisible();
});

test("en la rutina, la etiqueta de rol (Principal, Complementario, Accesorio) va siempre a la derecha del nombre", async ({ page, request }) => {
  const who = { email: `e2e-roles-${Date.now()}@example.com`, password: PASSWORD };
  expect((await request.post(`${API}/auth/register`, { data: { ...who, first_name: "Ana", last_name: "Roles", account_type: "independent" } })).status()).toBe(201);
  const h = { Authorization: `Bearer ${await apiToken(request, who)}` };
  await request.put(`${API}/me/sport-profile`, { data: PROFILE, headers: h });
  expect((await request.post(`${API}/me/workout-plans/generate`, { headers: h })).status()).toBe(201);

  await login(page, who);
  for (const width of [320, 390, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/training");
    await expect(page.locator(".exercise-line").first()).toBeVisible();
    const lines = await page.locator(".exercise-line").evaluateAll((els) => els.map((l) => {
      const name = l.querySelector("strong")!.getBoundingClientRect(), tag = l.querySelector(".exercise-tag")!.getBoundingClientRect();
      return { sameLine: tag.top < name.bottom - 2, rightOfName: tag.left >= name.right - 1, inside: tag.right <= l.getBoundingClientRect().right + 1 };
    }));
    expect(lines.length).toBeGreaterThan(5);
    expect(lines.every((l) => l.sameLine && l.rightOfName && l.inside), `ancho ${width}`).toBe(true);
  }
});
