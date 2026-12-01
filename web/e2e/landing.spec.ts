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

// Safari de iPhone amplía la página al enfocar un campo con letra menor de 16 px y no vuelve a su tamaño: la app se
// quedaba «ligeramente ampliada» tras escribir en el acceso. Chromium no hace ese zoom, pero sí mide la letra.
const smallFields = (page: import("@playwright/test").Page) => page.evaluate(() =>
  [...document.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=hidden]), select, textarea")]
    .filter((el) => el.getBoundingClientRect().width > 0)
    .map((el) => ({ field: el.getAttribute("aria-label") ?? el.getAttribute("type") ?? el.tagName, px: parseFloat(getComputedStyle(el).fontSize) }))
    .filter((f) => f.px < 16));

test("en móvil ningún campo de texto baja de 16 px (acceso y alta)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: /iniciar sesión|entrar|acceder/i }).first().click();
  expect(await smallFields(page), "campos del acceso").toEqual([]);
  await page.getByRole("button", { name: "Crear una cuenta nueva" }).click();
  await expect(page.getByLabel("Nombre")).toBeVisible();
  expect(await smallFields(page), "campos del alta").toEqual([]);
});
