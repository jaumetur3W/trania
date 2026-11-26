# Aplicaciones: clientes/trabajadores y administración

TranIA se entrega como **dos aplicaciones** que comparten código (`web/`) y API (`backend/`):

| | **App de clientes y trabajadores** | **Panel de administración** |
|---|---|---|
| Para quién | `MEMBER` (socios, también los que entrenan por su cuenta) y `TRAINER` (trabajadores) | `ADMIN` y `SUPERADMIN` |
| Formato hoy | PWA móvil instalable | PWA instalable + **aplicación de escritorio** (`.exe`) |
| Formato futuro | App Store y Google Play (Capacitor) | — |
| Build | `npm run build:app` → `web/dist/app` | `npm run build:admin` → `web/dist/admin` |
| Dev | `npm run dev:app` (:5173) | `npm run dev:admin` (:5174) |
| Registro | Sí (portada pública + alta de socio) | No: solo acceso (las cuentas las crea la administración) |

Cada rol pertenece a una única aplicación (`surfaceForRole` en `web/src/surface.ts`). Si alguien entra en la equivocada ve una pantalla que lo explica y, si están definidas `VITE_APP_URL` / `VITE_ADMIN_URL`, un enlace a la correcta. La autorización real sigue siendo del backend (RBAC por permisos): separar las apps es de experiencia de uso, no un control de seguridad.

Sin `VITE_SURFACE` (`npm run dev`, tests) la app decide por rol, como antes.

## Trabajadores (entrenadores) en la app

Navegación móvil propia, filtrada por permisos: **Clientes** (sus clientes asignados y su entrenamiento), **Clases**, **Acceso** (escáner QR) y **Perfil**. Ya no usan el panel de administración.

## PWA

Cada build emite `manifest.webmanifest`, `sw.js` e iconos (`web/public-app`, `web/public-admin`; el del panel lleva una franja inferior para distinguirlo). El service worker cachea el shell y los recursos con hash para abrir sin conexión; **nunca cachea la API** ni peticiones que no sean GET. Se registra solo en producción.

Despliegue: sirve `dist/app` y `dist/admin` como sitios estáticos distintos (p. ej. `app.tudominio.com` y `admin.tudominio.com`) con fallback de SPA a `index.html`, y compila con `VITE_API_URL` apuntando a la API. Añade ambos orígenes a `TRANIA_CORS_ORIGINS`.

## Escritorio (.exe) — `desktop/`

Electron que empaqueta el build del panel y lo sirve con un protocolo propio `trania://admin` (la SPA usa rutas sin `#`). Ventana con `contextIsolation` + `sandbox`, sin Node en la web, navegación restringida y enlaces externos al navegador del sistema.

```bash
cd desktop
npm install
VITE_API_URL=https://api.tudominio.com npm run dist:win    # genera release/*.exe (instalador NSIS + portable)
npm run start                                               # probar en local (requiere web/dist/admin)
```

`dist:win` se ejecuta mejor en Windows (o en CI con runner Windows); `dist:linux` / `dist:mac` análogos. La API debe aceptar el origen `trania://admin` (ya incluido en los orígenes CORS por defecto). El instalador no está firmado: para distribuirlo sin avisos de SmartScreen hace falta un certificado de firma de código.

## App Store y Google Play — Capacitor

`web/capacitor.config.ts` deja preparado el empaquetado de la **app de clientes** (`webDir: dist/app`, `com.trania.app`). No se añade como dependencia hasta que se necesite:

```bash
cd web
npm i -D @capacitor/cli && npm i @capacitor/core @capacitor/ios @capacitor/android
npm run build:app && npx cap add android && npx cap add ios && npx cap sync
```

Pendiente antes de publicar (requiere cuentas y decisiones de negocio): cuentas de Apple Developer / Google Play, iconos y splash nativos, política de privacidad, y revisar el cobro de membresías dentro de la app frente a las normas de pago in-app de Apple y Google. Notificaciones push y cámara (QR) nativas se añaden con plugins de Capacitor cuando se prioricen.

> `mobile/` (Expo / React Native, solo socios) sigue existiendo como alternativa nativa. La ruta recomendada es Capacitor sobre la PWA: un solo código para web y tiendas, y cubre también a los trabajadores.
