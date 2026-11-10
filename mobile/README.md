# TranIA Mobile (Expo · React Native · TypeScript)

Cliente móvil del **socio** (rol `MEMBER`). Pestañas: Inicio, Entrenar, Clases, Suscripciones, Perfil.
Tema PERFORMANCE TECH a partir de `design/tokens.json` (`src/theme/tokens.ts` está generado: no editar).

## Ejecutar

```bash
cd mobile
cp .env.example .env            # EXPO_PUBLIC_API_URL (emulador Android: http://10.0.2.2:8000; móvil físico: IP LAN del PC)
npm install --install-links=false   # .npmrc ya fija bin-links=false (disco exFAT sin symlinks)
node node_modules/expo/bin/cli start        # o: npm start  (luego a / i / escanear con Expo Go)
npm run typecheck
npm test
```

Todos los scripts llaman a `node node_modules/<pkg>/...` porque exFAT no admite los symlinks de `node_modules/.bin`
(no uses `npx expo` aquí). Cuenta de desarrollo: `user@trania.local` / `useruseruser`.

## Decisiones técnicas

- **Navegación: React Navigation (bottom-tabs)**. Solo hay cinco pestañas planas y los flujos secundarios (pago) son
  un `Modal`; expo-router añadiría convenciones de rutas y dependencias sin aportar aquí. La sesión decide qué se monta
  (login o pestañas), así que no hay navegación a pantallas protegidas.
- **Token JWT en `expo-secure-store`** (`src/lib/tokenStore.ts`), nunca AsyncStorage. Un 401 en una petición autenticada
  cierra la sesión y vuelve al login con aviso. Si el rol no es `MEMBER` se rechaza el login y no se guarda el token.
- **Capa API tipada** en `src/api.ts` (`createClient` con `fetch` inyectable, testeable). Sesión en `src/session.tsx` (contexto).
- **UI** en `src/ui/` con los mismos nombres que la web: Button, Card, StatCard, Badge, ProgressBar, Alert, Input/Field, Chip,
  QrCode (fondo blanco obligatorio), Avatar. Solo colores de tokens (los tintes son `token + alfa`; el blanco/negro del QR son requisito de lectura).
- **Pagos**: `POST /me/checkout`. `simulated: true` → pantalla propia «Modo de pruebas» (aprobar/rechazar vía
  `/simulate?approve=`); URL `https` externa → `expo-web-browser`. Después se consulta `GET /me/checkout/{id}` hasta 10 veces (1,5 s).
- **Foto**: `PUT /me/photo` (multipart, campo `file`, valida tipo JPEG/PNG/WebP y 2 MB en cliente); `GET /me/photo` se descarga
  con `Authorization` y se convierte a data URI. 404/405 se tratan como «sin foto».
- Sin datos inventados: lo que el API no devuelve se muestra como estado vacío.

## Estructura

```
App.tsx, index.js          raíz, fuentes, pestañas
src/api.ts                 cliente + tipos
src/session.tsx            contexto de sesión
src/lib/                   membership (días/estado), checkout (polling), format, labels, useLoad, tokenStore
src/ui/                    componentes reutilizables
src/screens/               Login, Home, Train, Classes, Subscriptions, Profile
src/__tests__/             jest (jest-expo + @testing-library/react-native)
```

## Pendiente / límites

- No se ha probado en dispositivo ni emulador (sin entorno nativo aquí); sí se comprobó que Metro empaqueta para Android.
- El flujo de pasarela externa (Stripe) con `expo-web-browser` no está probado; el selector de fotos tampoco.
