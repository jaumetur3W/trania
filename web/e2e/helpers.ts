import { expect, type Page } from "@playwright/test";

// Cuentas de desarrollo creadas por `reset-dev-data` (públicas, solo para la BD de e2e).
export const ADMIN = { email: "admin@traniagym.com", password: "adminadmin123" };
export const MEMBER = { email: "carolina@traniagym.com", password: "carolinacarolina" };
export const API = "http://localhost:8100";

export async function login(page: Page, who: { email: string; password: string }) {
  await page.goto("/");
  // La portada pública puede mostrar primero un botón de acceso
  const form = page.getByRole("form", { name: "Iniciar sesión" });
  if (!(await form.isVisible().catch(() => false))) {
    await page.getByRole("button", { name: /iniciar sesión|entrar|acceder/i }).first().click();
  }
  await page.getByLabel("Email").fill(who.email);
  await page.getByLabel("Contraseña", { exact: true }).fill(who.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("form", { name: "Iniciar sesión" })).toBeHidden();
}

export async function apiToken(request: import("@playwright/test").APIRequestContext, who: { email: string; password: string }) {
  const r = await request.post(`${API}/auth/login`, { form: { username: who.email, password: who.password } });
  expect(r.ok()).toBeTruthy();
  return (await r.json()).access_token as string;
}
