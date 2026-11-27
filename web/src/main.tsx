import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { AuthProvider } from "./auth";
import { BrandProvider } from "./brand";
import { countVisit } from "./visit";
import "./styles/base.css";
import "./styles/ui.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "")}>
      <AuthProvider>
        <BrandProvider>
          <App />
        </BrandProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);

// Visita anónima (solo un contador diario en el servidor; ver /privacidad)
countVisit();

// PWA: el service worker solo se registra en producción (y solo si el navegador lo soporta)
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => { /* sin SW la app funciona igual, solo sin modo offline */ });
  });
}
