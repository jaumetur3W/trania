# Design System · PERFORMANCE TECH

**Fuente única:** `design/tokens.json` → `node design/build-tokens.mjs` genera `web/src/styles/tokens.css` (variables CSS) y `mobile/src/theme/tokens.ts`. Web y móvil comparten tokens, por lo que no divergen. No se usan colores fuera de los tokens (única excepción funcional: fondo blanco del QR, exigido por los lectores).

| Token | Valor | Uso |
|---|---|---|
| `--color-background` | #101418 | fondo de app |
| `--color-surface` / `-raised` | #17232D / #1E2D39 | tarjetas / hover y superficies elevadas |
| `--color-primary` | #B7F529 | identidad, acción principal, métricas destacadas |
| `--color-secondary` | #27B5E8 | información, estadísticas, foco de teclado |
| `--color-text-primary` / `-secondary` | #F4F7F8 / #87939C | texto |
| `--color-success` / `--color-warning` | #42D98B / #FF9F43 | estados |
| `--color-danger` (extensión) | #FF6B6B | errores y acciones destructivas (la paleta original no definía rojo) |
| `--color-border` (extensión) | #2A3A47 | bordes |

Tipografía: **Archivo** (gruesa, sin serifa: titulares en peso 800, marca «TranIA» y cifras destacadas, clase `.num`) e **Inter** (texto y formularios), autoalojadas con `@fontsource-variable` (sin CDN). En el móvil, `@expo-google-fonts/archivo` (Black, ExtraBold, Bold) e Inter. Cada gimnasio puede elegir la de cabecera (Archivo, Inter o la del sistema); el valor antiguo `space_grotesk` equivale a Archivo.

Componentes (`web/src/ui/`): Button, Card, StatCard, Field/Input/Select/Textarea, Badge, ProgressBar, Alert, Table, Modal (role=dialog, Esc, retorno de foco), BarChart/LineChart (SVG accesibles), QrCode, WorkoutCard, Icon (set lineal propio), AdminShell/MemberShell (sidebar + topbar / navegación inferior).

Accesibilidad: foco visible, ARIA en progress/charts/dialog, `prefers-reduced-motion`, contraste: texto primario sobre fondo ≈ 17:1; texto secundario ≈ 6:1; texto oscuro sobre lima ≈ 14:1 (estimado, no medido con herramienta).
Estado: tokens y componentes implementados; **la app móvil solo comparte tokens** (pantallas reales pendientes).

## Campos de formulario en móvil

Todo `input`, `select` y `textarea` mide **16 px o más** en pantallas pequeñas o táctiles (`ui.css`, final del archivo). Safari de iPhone amplía la página al enfocar un campo con letra menor y no la devuelve a su tamaño, así que la app se quedaba «ligeramente ampliada» tras escribir en el acceso. No se usa `maximum-scale` ni `user-scalable=no`: impedirían hacer zoom a quien lo necesita. Dos tests E2E (`landing.spec.ts`, `runner.spec.ts`) miden la letra real de los campos a 390 px. Las contraseñas usan `PasswordInput` (web `ui/index.tsx`, móvil `ui/index.tsx`): un ojo que las muestra u oculta mientras se escriben; vuelven a estar ocultas al reabrir el formulario.
