import { resolve } from "node:path";
import { defineConfig, devices } from "@playwright/test";

// Los e2e arrancan su propio backend (BD «trania_e2e», simulador de pagos) y el front en puertos dedicados.
const API_PORT = 8100;
const WEB_PORT = 5174; // incluido en los orígenes CORS por defecto del backend
const PY = process.env.E2E_PYTHON ?? resolve("../.venv/bin/python"); // en CI: «python» del PATH
const DB = process.env.E2E_DATABASE_URL ?? "postgresql+psycopg://trania:trania_dev_pw@127.0.0.1:5433/trania_e2e";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${WEB_PORT}`, trace: "retain-on-failure", locale: "es-ES" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `"${PY}" e2e/prepare_backend.py && cd ../backend && "${PY}" -m uvicorn app.main:app --port ${API_PORT}`,
      url: `http://localhost:${API_PORT}/health`,
      timeout: 180_000,
      reuseExistingServer: false,
      env: { TRANIA_DATABASE_URL: DB, TRANIA_ENV: "development", TRANIA_PAYMENT_PROVIDER: "dev",
             TRANIA_APP_BASE_URL: `http://localhost:${WEB_PORT}` },
    },
    {
      command: `node node_modules/vite/bin/vite.js --port ${WEB_PORT} --strictPort`,
      url: `http://localhost:${WEB_PORT}`,
      timeout: 60_000,
      reuseExistingServer: false,
      env: { VITE_API_URL: `http://localhost:${API_PORT}` },
    },
  ],
});
