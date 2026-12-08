import { expect, test, type Page } from "@playwright/test";
import { API, apiToken, login } from "./helpers";

// Navegador real + backend real: tabla de series (estilo Hevy) y sugerencia de subir peso al llegar al objetivo.

const PASSWORD = "clave-larga-segura-1";
const PROFILE = {
  goal: "hypertrophy", experience_level: "intermediate", days_per_week: 3, session_minutes: 60,
  equipment: ["barbell", "dumbbell", "machine", "cable", "bench", "rack", "bodyweight"],
  limitations: [], limitations_note: null, height_cm: null, weight_kg: null, sports_history: null, health_data_consent: true,
};

// El lápiz solo está en la sesión desplegada, y cuál se despliega al entrar depende del día de la semana:
// hay que abrir la que se quiere editar (y localizarla por id, porque dos sesiones pueden llamarse igual).
async function openEditor(page: Page, session: { id: string; name: string; day_index: number }) {
  const item = page.locator(`[data-session="${session.id}"]`);
  const toggle = item.locator(".session-toggle");
  if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
  await item.getByRole("button", { name: `Editar ${session.name} (día ${session.day_index})` }).click();
}

test("al llegar al objetivo de repeticiones se sugiere más peso y se aplica a las series siguientes", async ({ page, request }) => {
  const who = { email: `e2e-runner-${Date.now()}@example.com`, password: PASSWORD };
  expect((await request.post(`${API}/auth/register`, { data: { ...who, accept_terms: true, first_name: "Ana", last_name: "Runner", account_type: "independent" } })).status()).toBe(201);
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
  expect((await request.post(`${API}/auth/register`, { data: { ...who, accept_terms: true, first_name: "Ana", last_name: "Roles", account_type: "independent" } })).status()).toBe(201);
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
      // el nombre puede ocupar dos líneas: la etiqueta se alinea con la PRIMERA (arriba), nunca debajo
      return { firstLine: Math.abs(tag.top - name.top) < 8, rightOfName: tag.left >= name.right - 1, inside: tag.right <= l.getBoundingClientRect().right + 1 };
    }));
    expect(lines.length).toBeGreaterThan(5);
    expect(lines.every((l) => l.firstLine && l.rightOfName && l.inside), `ancho ${width}`).toBe(true);
  }
});

test("el lápiz de una sesión edita ejercicios, series y día, y queda guardado", async ({ page, request }) => {
  const who = { email: `e2e-edit-${Date.now()}@example.com`, password: PASSWORD };
  expect((await request.post(`${API}/auth/register`, { data: { ...who, accept_terms: true, first_name: "Ana", last_name: "Editor", account_type: "independent" } })).status()).toBe(201);
  const h = { Authorization: `Bearer ${await apiToken(request, who)}` };
  await request.put(`${API}/me/sport-profile`, { data: PROFILE, headers: h });
  const plan = await (await request.post(`${API}/me/workout-plans/generate`, { headers: h })).json();
  const session = plan.sessions[0];
  const first = session.exercises[0].exercise_name as string;
  const second = session.exercises[1].exercise_name as string;

  await login(page, who);
  await page.goto("/training");
  // la tarjeta ya no trae selector de día: se asigna desde el lápiz
  await expect(page.getByLabel(/Día de la semana de/)).toHaveCount(0);
  await openEditor(page, session);

  await page.getByLabel("Día de la semana").selectOption("6");                      // domingo
  await page.getByLabel(`Series de ${first}`).fill("5");
  await page.getByRole("button", { name: `Quitar ${second}` }).click();
  await page.getByRole("button", { name: "Añadir ejercicio" }).click();
  await page.getByLabel("Buscar ejercicio").fill("curl");
  await page.getByRole("button", { name: /^.*curl.* · /i }).first().click();
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // en pantalla: el día asignado se ve en la tarjeta
  await expect(page.getByText("Domingo").first()).toBeVisible();
  // y en el servidor
  const saved = await (await request.get(`${API}/workout-plans/${plan.id}`, { headers: h })).json();
  const s = saved.sessions.find((x: { id: string }) => x.id === session.id);
  expect(s.weekday).toBe(6);
  expect(s.exercises[0].sets).toBe(5);
  expect(s.exercises.map((e: { exercise_name: string }) => e.exercise_name)).not.toContain(second);
  expect(s.exercises.at(-1).role).toBe("accessory");
});

test("en móvil, ni la tabla de series ni el editor de la rutina tienen campos por debajo de 16 px", async ({ page, request }) => {
  const who = { email: `e2e-zoom-${Date.now()}@example.com`, password: PASSWORD };
  expect((await request.post(`${API}/auth/register`, { data: { ...who, accept_terms: true, first_name: "Ana", last_name: "Zoom", account_type: "independent" } })).status()).toBe(201);
  const h = { Authorization: `Bearer ${await apiToken(request, who)}` };
  await request.put(`${API}/me/sport-profile`, { data: PROFILE, headers: h });
  const plan = await (await request.post(`${API}/me/workout-plans/generate`, { headers: h })).json();
  const log = await (await request.post(`${API}/me/workouts/start`, { data: { session_id: plan.sessions[0].id }, headers: h })).json();

  const small = () => page.evaluate(() =>
    [...document.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=hidden]), select, textarea")]
      .filter((el) => el.getBoundingClientRect().width > 0)
      .map((el) => ({ field: el.getAttribute("aria-label") ?? el.tagName, px: parseFloat(getComputedStyle(el).fontSize) }))
      .filter((f) => f.px < 16));

  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, who);
  await page.goto(`/training/session/${log.id}`);
  await expect(page.getByLabel("Peso serie 1").first()).toBeVisible();
  expect(await small(), "tabla de series").toEqual([]);

  await page.goto("/training");
  await openEditor(page, plan.sessions[0]);
  await expect(page.getByLabel("Día de la semana")).toBeVisible();
  expect(await small(), "editor de la sesión").toEqual([]);
});

test("se acuerda de la última vez (aunque la sesión no se cerrara) y los «?» explican el descanso, las repeticiones y el peso", async ({ page, request }) => {
  const who = { email: `e2e-memory-${Date.now()}@example.com`, password: PASSWORD };
  expect((await request.post(`${API}/auth/register`, { data: { ...who, accept_terms: true, first_name: "Ana", last_name: "Memoria", account_type: "independent" } })).status()).toBe(201);
  const h = { Authorization: `Bearer ${await apiToken(request, who)}` };
  await request.put(`${API}/me/sport-profile`, { data: PROFILE, headers: h });
  const plan = await (await request.post(`${API}/me/workout-plans/generate`, { headers: h })).json();
  const sid = plan.sessions[0].id;

  // Primera vez: registra 8 × 50 y abandona la sesión SIN terminarla
  const first = await (await request.post(`${API}/me/workouts/start`, { data: { session_id: sid }, headers: h })).json();
  const el = first.exercises[0];
  expect((await request.post(`${API}/me/workouts/${first.id}/exercises/${el.id}/sets`, { data: { reps: 8, weight_kg: 50, rir: 2 }, headers: h })).status()).toBe(201);
  expect((await request.post(`${API}/me/workouts/${first.id}/abandon`, { headers: h })).ok()).toBeTruthy();

  // Segunda vez, en el navegador: recuerda peso y repeticiones
  const second = await (await request.post(`${API}/me/workouts/start`, { data: { session_id: sid }, headers: h })).json();
  await login(page, who);
  await page.goto(`/training/session/${second.id}`);
  const card = page.locator(".card", { has: page.getByRole("heading", { name: el.exercise_name, exact: true }) });
  await expect(card.getByText(/Última vez \(/)).toContainText("50 kg × 8");
  await expect(card.getByLabel("Peso serie 1")).toHaveValue("50");
  await expect(card.getByLabel("Repeticiones serie 1")).toHaveValue("8");

  // «?»: descanso, repeticiones y peso
  await card.getByRole("button", { name: /¿Por qué este descanso\?/ }).click();
  await expect(card.getByRole("region", { name: "¿Por qué este descanso?" })).toContainText("entre series");
  await card.getByRole("button", { name: /¿Por qué estas series y repeticiones\?/ }).click();
  await expect(card.getByRole("region", { name: "¿Por qué estas series y repeticiones?" })).toContainText("Más o menos repeticiones");
  await card.getByRole("button", { name: /¿Por qué este peso\?/ }).click();
  await expect(card.getByRole("region", { name: "¿Por qué este peso?" })).toContainText("hiciste 50 kg × 8");
  await card.getByRole("button", { name: /¿Por qué este ejercicio y por qué ahora\?/ }).click();
  await expect(card.getByRole("region")).toContainText("Por qué lo eligió TranIA");
});

test("Entrenar enseña la sesión que toca hoy según el día enlazado (no la primera) y la marca en la lista", async ({ page, request }) => {
  const who = { email: `e2e-today-${Date.now()}@example.com`, password: PASSWORD };
  expect((await request.post(`${API}/auth/register`, { data: { ...who, accept_terms: true, first_name: "Ana", last_name: "Hoy", account_type: "independent" } })).status()).toBe(201);
  const h = { Authorization: `Bearer ${await apiToken(request, who)}` };
  await request.put(`${API}/me/sport-profile`, { data: PROFILE, headers: h });
  const plan = await (await request.post(`${API}/me/workout-plans/generate`, { headers: h })).json();
  const today = (new Date().getDay() + 6) % 7;                                          // 0 = lunes
  const days = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
  // la ÚLTIMA sesión de la rutina es la de hoy y las demás no tienen día
  const sessions = plan.sessions.map((s: { id: string }, i: number) => ({ id: s.id, weekday: i === plan.sessions.length - 1 ? today : null }));
  expect((await request.put(`${API}/workout-plans/${plan.id}/schedule`, { data: { sessions }, headers: h })).ok()).toBeTruthy();

  await login(page, who);
  await page.goto("/training");
  const top = page.locator(".workout").first();
  await expect(top.getByText(`Hoy · ${days[today]}`)).toBeVisible();                   // no «Hoy» a secas: dice qué día es
  const mine = page.locator(`[data-session="${plan.sessions[plan.sessions.length - 1].id}"]`);
  await expect(mine.getByText("Hoy toca")).toBeVisible();
  await expect(page.getByText("Hoy toca")).toHaveCount(1);
});
