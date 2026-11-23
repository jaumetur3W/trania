import { expect, test } from "@playwright/test";
import { ADMIN, API, MEMBER, apiToken, login } from "./helpers";

test.beforeAll(async ({ request }) => {
  // El administrador activa el pago online (viene desactivado por defecto)
  const token = await apiToken(request, ADMIN);
  const me = await (await request.get(`${API}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })).json();
  const r = await request.patch(`${API}/gyms/${me.gym_id}/online-payments`, { data: { enabled: true }, headers: { Authorization: `Bearer ${token}` } });
  expect(r.ok()).toBeTruthy();
});

test("el socio contrata online con el simulador y queda registrado el pago", async ({ page, request }) => {
  await login(page, MEMBER);
  await page.goto("/subscriptions");
  await page.getByRole("button", { name: /pagar siguiente periodo|contratar online/i }).first().click();
  await expect(page.getByText("Modo de pruebas")).toBeVisible();
  await page.getByRole("button", { name: "Simular pago correcto" }).click();
  await expect(page.getByText("¡Pago confirmado!")).toBeVisible();

  const token = await apiToken(request, ADMIN);
  const pays = await (await request.get(`${API}/payments?status=paid`, { headers: { Authorization: `Bearer ${token}` } })).json();
  expect(pays.some((p: { concept: string }) => p.concept?.startsWith("Compra online"))).toBeTruthy();
});

test("un pago rechazado no activa nada", async ({ page }) => {
  await login(page, MEMBER);
  await page.goto("/subscriptions");
  await page.getByRole("button", { name: /pagar siguiente periodo|contratar online/i }).first().click();
  await page.getByRole("button", { name: "Simular pago rechazado" }).click();
  await expect(page.getByText("El pago no se ha completado")).toBeVisible();
});
