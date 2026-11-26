/// <reference types="vitest" />
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// Sin @types/node: declaramos solo lo que usamos de process.
declare const process: { env: Record<string, string | undefined> };

type Surface = "app" | "admin";

const SURFACES: Record<Surface, { title: string; name: string; short: string; description: string; start: string; icons: string }> = {
  app: {
    title: "TranIA",
    name: "TranIA · Entrena y gestiona tu día",
    short: "TranIA",
    description: "App de clientes y trabajadores: entrenamientos, clases, progreso y acceso al gimnasio.",
    start: "/",
    icons: "app",
  },
  admin: {
    title: "TranIA Admin",
    name: "TranIA · Panel de administración",
    short: "TranIA Admin",
    description: "Panel de administración del gimnasio: socios, pagos, clases, equipo e instalaciones.",
    start: "/",
    icons: "admin",
  },
};

/** Service worker mínimo: shell offline y caché de recursos con hash; nunca cachea la API ni peticiones no GET. */
const serviceWorker = (surface: Surface) => `/* TranIA ${surface} · generado en build */
const CACHE = "trania-${surface}-" + "__BUILD__";
const SHELL = ["/", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return; // API y terceros: siempre red
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(() => caches.match("/")));
    return;
  }
  if (url.pathname.startsWith("/assets/")) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
        return res;
      })),
    );
  }
});
`;

function pwa(surface: Surface): Plugin {
  const s = SURFACES[surface];
  let isBuild = false;
  return {
    name: "trania-pwa",
    configResolved(c) { isBuild = c.command === "build"; },
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        const build = isBuild;
        const tags = [
          { tag: "meta", attrs: { name: "theme-color", content: "#101418" }, injectTo: "head" as const },
          { tag: "meta", attrs: { name: "description", content: s.description }, injectTo: "head" as const },
          { tag: "meta", attrs: { name: "mobile-web-app-capable", content: "yes" }, injectTo: "head" as const },
          { tag: "meta", attrs: { name: "apple-mobile-web-app-capable", content: "yes" }, injectTo: "head" as const },
          { tag: "meta", attrs: { name: "apple-mobile-web-app-title", content: s.short }, injectTo: "head" as const },
          { tag: "meta", attrs: { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" }, injectTo: "head" as const },
          { tag: "link", attrs: { rel: "icon", type: "image/png", href: "/icon-192.png" }, injectTo: "head" as const },
          { tag: "link", attrs: { rel: "apple-touch-icon", href: "/apple-touch-icon.png" }, injectTo: "head" as const },
          ...(build ? [{ tag: "link", attrs: { rel: "manifest", href: "/manifest.webmanifest" }, injectTo: "head" as const }] : []),
        ];
        return { html: html.replace(/<title>.*<\/title>/, `<title>${s.title}</title>`), tags };
      },
    },
    generateBundle() {
      const manifest = {
        name: s.name,
        short_name: s.short,
        description: s.description,
        lang: "es",
        start_url: s.start,
        scope: "/",
        id: `/?surface=${surface}`,
        display: "standalone",
        orientation: surface === "app" ? "portrait" : "any",
        background_color: "#101418",
        theme_color: "#101418",
        categories: ["fitness", "health", "sports"],
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      };
      this.emitFile({ type: "asset", fileName: "manifest.webmanifest", source: JSON.stringify(manifest, null, 2) });
      this.emitFile({ type: "asset", fileName: "sw.js", source: serviceWorker(surface).replace("__BUILD__", Date.now().toString(36)) });
    },
  };
}

// `vite build --mode app|admin` produce cada aplicación; sin modo (dev/tests) = una sola app que decide por rol.
export default defineConfig(({ mode }) => {
  const surface: Surface = mode === "admin" ? "admin" : "app";
  const explicit = mode === "admin" || mode === "app";
  return {
    plugins: explicit ? [react(), pwa(surface)] : [react()],
    base: process.env.VITE_BASE_URL ?? "/",
    ...(explicit ? { publicDir: SURFACES[surface].icons === "admin" ? "public-admin" : "public-app" } : {}),
    define: explicit ? { "import.meta.env.VITE_SURFACE": JSON.stringify(mode) } : {},
    build: { outDir: explicit ? `dist/${mode}` : "dist", emptyOutDir: true },
    server: { port: 5173 },
    test: { exclude: ["e2e/**", "node_modules/**"], environment: "jsdom", globals: true, setupFiles: ["./src/setupTests.ts"] },
  };
});
