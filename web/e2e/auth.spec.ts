import { expect, test } from "@playwright/test";
import { ADMIN, MEMBER, login } from "./helpers";

test("credenciales incorrectas muestran error y no entran", async ({ page }) => {
  await page.goto("/");
  const form = page.getByRole("form", { name: "Iniciar sesión" });
  if (!(await form.isVisible().catch(() => false))) await page.getByRole("button", { name: /iniciar sesión|entrar|acceder/i }).first().click();
  await page.getByLabel("Email").fill("nadie@traniagym.com");
  await page.getByLabel("Contraseña").fill("incorrecta-123456");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("Email o contraseña incorrectos")).toBeVisible();
});

test("el administrador entra y ve su panel de gestión", async ({ page }) => {
  await login(page, ADMIN);
  await expect(page.getByRole("link", { name: "Socios" }).first()).toBeVisible();
  await page.getByRole("link", { name: "Socios" }).first().click();
  await expect(page.getByText("Carolina").first()).toBeVisible();
});

test("el socio entra a su vista y no ve la gestión del gimnasio", async ({ page }) => {
  await login(page, MEMBER);
  await expect(page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Entrenar" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Socios" })).toHaveCount(0);
});
