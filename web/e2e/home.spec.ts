import { expect, test, type APIRequestContext } from "@playwright/test";
import { API, apiToken, login } from "./helpers";

// Navegador real + backend real (sin mocks): lo que ve en Inicio quien tiene una rutina, y qué pasa con el QR sin gimnasio.

const PASSWORD = "clave-larga-segura-1";
const PROFILE = {
  goal: "hypertrophy", experience_level: "beginner", days_per_week: 3, session_minutes: 60,
  equipment: ["barbell", "dumbbell", "machine", "cable", "bench", "rack", "bodyweight"],
  limitations: [], limitations_note: null, height_cm: null, weight_kg: null, sports_history: null, health_data_consent: true,
};
/** 0 = lunes … 6 = domingo (JavaScript cuenta desde el domingo). */
const weekday = (d: Date) => (d.getDay() + 6) % 7;

/** Persona que entrena por su cuenta: espacio personal con rutinas inteligentes, sin gimnasio y por tanto sin QR. */
async function newPersonalUser(request: APIRequestContext) {
  const who = { email: `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`, password: PASSWORD };
  const r = await request.post(`${API}/auth/register`, { data: { ...who, accept_terms: true, first_name: "Ana", last_name: "Prueba", account_type: "independent" } });
  expect(r.status()).toBe(201);
  return who;
}

test("Inicio muestra «Tu entrenamiento de hoy» y, tras entrenar hoy, «Tu siguiente sesión»", async ({ page, request }) => {
  const who = await newPersonalUser(request);
  const h = { Authorization: `Bearer ${await apiToken(request, who)}` };
  expect((await request.put(`${API}/me/sport-profile`, { data: PROFILE, headers: h })).ok()).toBeTruthy();
  const gen = await request.post(`${API}/me/workout-plans/generate`, { headers: h });
  expect(gen.status()).toBe(201);
  const plan = await gen.json();

  // La primera sesión toca HOY y las demás en días distintos: el resultado no depende del día en que se ejecute el test
  const today = weekday(new Date());
  const sessions = plan.sessions.map((s: { id: string }, i: number) => ({ id: s.id, weekday: (today + (i === 0 ? 0 : i + 1)) % 7 }));
  expect((await request.put(`${API}/workout-plans/${plan.id}/schedule`, { data: { sessions }, headers: h })).ok()).toBeTruthy();

  await login(page, who);
  await expect(page.getByText("Tu entrenamiento de hoy")).toBeVisible();
  await expect(page.getByRole("heading", { name: plan.sessions[0].name, exact: true })).toBeVisible();
  await expect(page.getByText("Tu siguiente sesión")).toHaveCount(0);

  // Entrena hoy (sesión completa registrada por la API) y recarga: ahora toca la siguiente
  const log = await (await request.post(`${API}/me/workouts/start`, { data: { session_id: plan.sessions[0].id }, headers: h })).json();
  for (const ex of log.exercises) {
    const r = await request.post(`${API}/me/workouts/${log.id}/exercises/${ex.id}/sets`, { data: { reps: 8, weight_kg: 40, rir: 2 }, headers: h });
    expect(r.status()).toBe(201);
  }
  expect((await request.post(`${API}/me/workouts/${log.id}/finish`, { data: { feeling: 4 }, headers: h })).ok()).toBeTruthy();

  await page.reload();
  await expect(page.getByText("Tu siguiente sesión")).toBeVisible();
  await expect(page.getByRole("heading", { name: plan.sessions[1].name, exact: true })).toBeVisible();
  await expect(page.getByText("Hoy ya has entrenado")).toBeVisible();
  await expect(page.getByText("Tu entrenamiento de hoy")).toHaveCount(0);
});

test("quien entrena por su cuenta no tiene QR: se le ofrece unirse a un gimnasio cercano", async ({ page, request }) => {
  const who = await newPersonalUser(request);
  await login(page, who);

  await page.getByRole("button", { name: "Ver mi QR de acceso" }).click();
  await expect(page.getByRole("heading", { name: "Aún no tienes gimnasio" })).toBeVisible();
  await page.getByRole("button", { name: "Ver gimnasios cercanos" }).click();

  await expect(page.getByRole("heading", { name: "Gimnasios cercanos" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "TranIA Gym" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Entrenar sin gimnasio" })).toHaveCount(0);   // ya entrena por su cuenta

  const search = page.getByLabel("Buscar gimnasio por nombre o ciudad");
  await search.fill("madrid");
  await expect(page.getByRole("heading", { name: "TranIA Gym" })).toBeVisible();
  await search.fill("zzz");
  await expect(page.getByText(/Ningún gimnasio coincide/)).toBeVisible();
});
