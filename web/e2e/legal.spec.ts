import { expect, test } from "@playwright/test";
import { API } from "./helpers";

// Navegador real + backend real: documentos legales públicos, aceptación al registrarse y eliminación de la cuenta.

test("los documentos legales se leen sin iniciar sesión y se navega entre ellos", async ({ page }) => {
  await page.goto("/terminos");
  await expect(page.getByRole("heading", { level: 1, name: "Términos y condiciones de uso" })).toBeVisible();
  await page.getByRole("navigation", { name: "Documentos legales" }).getByRole("link", { name: "Política de privacidad" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Política de privacidad" })).toBeVisible();
  await expect(page).toHaveURL(/\/privacidad$/);
  await page.goto("/seguridad-datos");
  await expect(page.getByRole("heading", { level: 1, name: "Seguridad y tratamiento de datos" })).toBeVisible();
  await page.goto("/encargo-tratamiento");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Contrato de encargo");
});

test("registrarse exige aceptar términos y privacidad; la cuenta guarda la aceptación y se puede eliminar desde la app", async ({ page, request }) => {
  const who = { email: `e2e-legal-${Date.now()}@example.com`, password: "clave-larga-segura-1" };

  // el servidor rechaza un alta sin aceptación
  const sinAceptar = await request.post(`${API}/auth/register`, { data: { ...who, first_name: "Ana", last_name: "Legal", account_type: "independent" } });
  expect(sinAceptar.status()).toBe(422);

  await page.goto("/");
  await page.getByRole("button", { name: /iniciar sesión|entrar|acceder/i }).first().click();
  await page.getByRole("button", { name: "Crear una cuenta nueva" }).click();
  await page.getByLabel("Nombre").fill("Ana");
  await page.getByLabel("Apellidos").fill("Legal");
  await page.getByLabel("Email").fill(who.email);
  await page.getByLabel("Contraseña", { exact: true }).fill(who.password);
  const crear = page.getByRole("button", { name: "Crear cuenta" });
  await expect(crear).toBeDisabled();                                                // sin casilla no se puede
  await page.getByLabel(/He leído y acepto los términos y condiciones/).check();
  await expect(crear).toBeEnabled();
  await crear.click();
  await expect(page.getByRole("form", { name: "Iniciar sesión" })).toBeHidden();

  // eliminar la cuenta desde «Mi cuenta»
  await page.getByRole("button", { name: "Mi cuenta y privacidad" }).click();
  await page.getByRole("button", { name: "Eliminar mi cuenta" }).click();
  await page.getByLabel("Confirmación para eliminar la cuenta").fill("ELIMINAR");
  await page.getByRole("button", { name: "Eliminar definitivamente" }).click();
  await expect(page.getByRole("form", { name: "Iniciar sesión" }).or(page.getByRole("button", { name: /iniciar sesión/i }).first())).toBeVisible();

  // la cuenta ya no entra
  const login = await request.post(`${API}/auth/login`, { form: { username: who.email, password: who.password } });
  expect(login.ok()).toBeFalsy();
});
