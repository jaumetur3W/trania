const { app, BrowserWindow, Menu, net, protocol, shell } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { SCHEME, HOST, resolveAsset } = require("./protocol");

// Build del panel: junto a la app empaquetada (extraResources) o, en desarrollo, en ../web/dist/admin.
const rendererDir = app.isPackaged ? path.join(process.resourcesPath, "renderer") : path.join(__dirname, "..", "web", "dist", "admin");
const ORIGIN = `${SCHEME}://${HOST}`;

// La SPA necesita un origen "estándar" (localStorage, fetch con CORS) → esquema privilegiado.
protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

function createWindow() {
  const win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 960, minHeight: 640,
    backgroundColor: "#101418",
    title: "TranIA Admin",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  // Solo se navega dentro de la app; los enlaces externos (facturas, Stripe…) van al navegador del sistema.
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith(ORIGIN)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); }
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  void win.loadURL(`${ORIGIN}/`);
}

const lock = app.requestSingleInstanceLock();
if (!lock) app.quit();
else {
  app.on("second-instance", () => {
    const [w] = BrowserWindow.getAllWindows();
    if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
  });
  app.whenReady().then(() => {
    protocol.handle(SCHEME, (request) => {
      const file = resolveAsset(rendererDir, request.url);
      if (!file) return new Response("Not found", { status: 404 });
      return net.fetch(pathToFileURL(file).toString());
    });
    Menu.setApplicationMenu(null);
    createWindow();
    app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
}
