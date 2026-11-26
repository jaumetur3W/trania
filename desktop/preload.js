const { contextBridge } = require("electron");

// Única superficie expuesta al panel web: marca de "estoy en escritorio" (sin acceso a Node).
contextBridge.exposeInMainWorld("traniaDesktop", { platform: process.platform, version: process.env.npm_package_version ?? null });
