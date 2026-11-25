/// <reference types="vitest" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Sin @types/node: declaramos solo lo que usamos de process.
declare const process: { env: Record<string, string | undefined> };

export default defineConfig({
  plugins: [react()],
  base: process.env.VITE_BASE_URL ?? "/",
  server: { port: 5173 },
  test: { exclude: ["e2e/**", "node_modules/**"], environment: "jsdom", globals: true, setupFiles: ["./src/setupTests.ts"] },
});
