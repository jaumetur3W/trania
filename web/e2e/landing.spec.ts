import { expect, test } from "@playwright/test";
import { API } from "./helpers";

// Navegador real + backend real: portada pública (antes de iniciar sesión) y contador anónimo de visitas.

test("la portada enseña una demostración tocable y «Crear mi cuenta» abre el alta", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: /un plan de entrenamiento que te explica cada decisión/i })).toBeVisible();

  const demo = page.getByRole("region", { name: "Demostración interactiva de la tabla de series" });
  await demo.getByRole("button", { name: "Registrar serie 1" }).click();
  await expect(demo.getByText("¡Objetivo alcanzado!")).toBeVisible();
  await expect(demo.getByRole("timer", { name: "Descanso" })).toBeVisible();
  await demo.getByRole("button", { name: "Subir a 45 kg" }).click();
  await expect(demo.getByText(/Las próximas series están a 45 kg/)).toBeVisible();
  await expect(demo.getByRole("group", { name: "serie 2 pendiente" })).toContainText("45");
  await demo.getByRole("button", { name: "Empezar de nuevo" }).click();
  await expect(demo.getByRole("group", { name: "serie 1 pendiente" })).toBeVisible();

  // sin desbordes en móvil
  await page.setViewportSize({ width: 360, height: 800 });
  await page.reload();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);

  await page.getByRole("button", { name: "Crear mi cuenta" }).first().click();
  await expect(page.getByRole("form", { name: "Iniciar sesión" })).toBeVisible();
  await expect(page.getByLabel("Nombre")).toBeVisible();                               // ya está en modo «crear cuenta»
  await expect(page.getByLabel(/He leído y acepto los términos y condiciones/)).toBeVisible();
});

test("el contador de visitas responde sin sesión y no guarda nada del visitante", async ({ request }) => {
  const r = await request.post(`${API}/public/visit`, { headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/130 Safari/537.36" } });
  expect(r.status()).toBe(204);
  expect(await r.text()).toBe("");
  // y las métricas de la plataforma no son públicas
  expect((await request.get(`${API}/platform/summary`)).status()).toBe(401);
});
