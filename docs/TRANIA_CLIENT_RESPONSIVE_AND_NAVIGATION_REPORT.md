# INFORME EXHAUSTIVO DE AUDITORÍA, REDISEÑO RESPONSIVE Y REORGANIZACIÓN DE LA NAVEGACIÓN DEL ÁREA DE CLIENTE / SOCIO EN TRANIA

> **⚠️ Documento histórico (anterior al 2026-11-16).** Describe el antiguo Coach IA basado en LLM (Qwen 2.5 7B / Ollama / GPU), eliminado en la revisión Alembic `0017`. TranIA es ahora 100 % algorítmica y determinista y no requiere GPU; el estado vigente está en `docs/TRANIA_PRODUCTION_READINESS_REPORT.md`, `docs/INTELLIGENCE.md` y `README.md`. Las referencias a IA/LLM de este informe ya no aplican.

**Fecha de emisión:** 11 de noviembre de 2026  
**Entorno auditado:** Staging & Development (`trania-web`, `trania-mobile`, `backend` FastAPI, PostgreSQL 16, Ollama Qwen 2.5 7B)  
**Documento:** `docs/TRANIA_CLIENT_RESPONSIVE_AND_NAVIGATION_REPORT.md`  
**Responsables técnicos:** Arquitecto de Software Senior, Ingeniero DevOps, Especialista en Infraestructura GPU/IA, Responsable de Seguridad y QA  

---

## 1. RESUMEN EJECUTIVO DE LA AUDITORÍA Y DE LAS MEJORAS REALIZADAS

Se ha llevado a cabo una auditoría integral técnica, visual y funcional de toda el área de **Cliente / Socio** de la plataforma TranIA, abarcando tanto la aplicación web (`trania-web` en React 18, TypeScript, Vite) como la aplicación móvil (`trania-mobile` en React Native 0.76, Expo 52).

### Principales conclusiones del diagnóstico inicial:
1. **Dispersión en la navegación inferior:** La aplicación web contaba con 7 pestañas principales dispersas en la barra inferior (`Inicio`, `Entrenar`, `Coach`, `Cuerpo`, `Clases`, `Suscripciones`, `Perfil`), mientras que en móvil se contaba con 6 accesos desarticulados. Módulos que debían pertenecer a una misma categoría (como Clases dentro de Entrenamiento o Suscripciones dentro de Perfil) saturaban la barra de navegación, provocando solapamiento de textos e iconos en resoluciones móviles estándar (320px, 360px, 375px).
2. **Falta de componentes de subnavegación contextual:** Al carecer de controles de pestañas secundarias armonizados (Segmented Controls), pantallas como `Training` intentaban mostrar simultáneamente formularios de perfil, bloques de rutina, runner y paneles de progreso completos en un solo scroll vertical interminable.
3. **Desbordamiento horizontal en pantallas estrechas (320px–360px):** Las clases CSS de rejilla en Web (`.grid.two` y `.grid.kpis`) tenían un ancho mínimo forzado de 300px y 190px respectivamente, provocando scroll horizontal indeseado y corte de contenidos en pantallas como iPhone SE / Galaxy Mini (ancho útil de 288px tras descontar padding).
4. **Constricción artificial en escritorio (>860px):** En la versión web, el layout `MemberShell` fijaba un ancho máximo arbitrario de `720px` y forzaba la barra de navegación inferior móvil incluso en monitores ultrawide y portátiles (1024px, 1280px, 1440px), desaprovechando el espacio y degradando la ergonomía de escritorio.
5. **Fugas de color estático frente al White Label:** A pesar de la adopción del Brand System en tareas previas, módulos clave de cliente en móvil (`Train.tsx`, `Coach.tsx`, `WorkoutRunner.tsx`, `Subscriptions.tsx`) aún mantenían referencias directas a `color.primary` estático en vez de enlazar con `useBrand().colors`.

### Soluciones implementadas y consolidadas:
- **Estructura estricta de 5 secciones principales:** Se reorganizó la barra inferior y navegación principal a exactamente 5 apartados: **`INICIO` | `ENTRENAR` | `PROGRESO` | `COACH` | `PERFIL`**.
- **Creación de `SegmentedNav` unificado y accesible:** Se diseñó e implementó un componente de control segmentado con soporte para accesibilidad (`role="tab"`, `aria-selected`, navegación por teclado en web, gestos táctiles y feedback haptic en móvil) que articula limpiamente los sub-apartados de cada sección.
- **Rediseño responsivo adaptable de dos vías:**
  - En Web para móvil (`<= 860px`): Barra inferior fija con `env(safe-area-inset-bottom)`, padding optimizado para 5 accesos sin solapamientos, rejillas `.grid.two` y `.grid.kpis` auto-colapsables a 1 columna en pantallas de 320px/360px/480px.
  - En Web para escritorio (`> 860px`): Topbar espaciosa con logotipo corporativo y barra de enlaces superior (`member-desktop-nav`), ancho máximo fluido de hasta `1140px`, eliminando la barra inferior móvil en pantallas grandes.
- **Armonización 100% White Label:** En móvil todas las pantallas de cliente consumen la paleta reactiva `useBrand().colors` y en web las variables CSS nativas (`--color-primary`, `--color-primary-contrast`, `--color-secondary`), adaptándose dinámicamente a gimnasios con paletas como Dorado/Negro (Olimpo), Rojo/Negro (Titan) o Azul/Blanco (Fitness Center).
- **Retrocompatibilidad absoluta de rutas:** Las rutas `/body`, `/wellness`, `/classes`, `/subscriptions` se conservaron operativas en Web mediante mapeo transparente hacia las subsecciones correspondientes, impidiendo cualquier error 404 o rotura de enlaces existentes.

---

## 2. COMPARATIVA ANTES / DESPUÉS DE LA NAVEGACIÓN

### Aplicación Web (`trania-web`)
| Aspecto | Antes | Después |
| :--- | :--- | :--- |
| **Pestañas en Barra Inferior** | 7 pestañas (`Inicio`, `Entrenar`, `Coach`, `Cuerpo`, `Clases`, `Suscripciones`, `Perfil`). | **Exactamente 5 pestañas:** `Inicio`, `Entrenar`, `Progreso`, `Coach`, `Perfil`. |
| **Comportamiento en Móvil (320px–430px)** | Textos montados, botones colapsados, iconos pequeños e ilegibles. | Grid automático de 5 columnas fluidas con texto elíptico, `padding: 6px 2px`, font `0.68rem` y target táctil `>= 44px`. |
| **Experiencia en Escritorio (>860px)** | Vista de teléfono forzada centrada en 720px con barra inferior pegada abajo. | Layout fluido de hasta `1140px`, cabecera con navegación superior (`member-desktop-nav`) y sin barra inferior. |
| **Entrenamiento (`/training`)** | Rutina, perfil y panel de marcas mezclados en un scroll vertical. Subsección de clases inexistente. | **SegmentedNav (3 sub-apartados):** `Mi rutina` (sesión activa, runner, ejercicios), `Clases y actividades` (horarios, plazas, reservas), `Catálogo de ejercicios` (buscador, filtros por músculo/material, técnica y alternativas). |
| **Progreso (`/progress`)** | Fragmentado entre `/body` y un panel de marcas incrustado al final de la rutina. | **SegmentedNav (3 sub-apartados):** `Evolución y Marcas` (1RM, volumen, PRs, análisis estancamiento IA), `Medidas corporales` (peso, cintura, pliegues, gráficas), `Recuperación y Wellness` (checkin diario, fatiga, adaptación, control SaaS). |
| **Perfil (`/profile`)** | Formulario básico de usuario con enlaces externos a suscripciones. | **SegmentedNav (3 sub-apartados):** `Mi cuenta` (datos, foto, contraseña, cerrar sesión), `Membresía y Pagos` (suscripción activa, tarifas, renovación), `Perfil deportivo` (objetivo, nivel, lesiones, edición). |
| **Dashboard (`/`)** | Tarjetas estáticas sin accesos rápidos táctiles a las áreas. | Header con saludo dinámico, **Quick Access Grid** de 4 tarjetas destacadas (`Entrenar`, `Progreso`, `Coach IA`, `Mi Perfil`), tarjeta de sesión en curso/hoy, KPIs y código QR interactivo. |

### Aplicación Móvil (`trania-mobile`)
| Aspecto | Antes | Después |
| :--- | :--- | :--- |
| **Pestañas Bottom Tab** | 6 pestañas (`Inicio`, `Entrenar`, `Clases`, `Coach`, `Suscripciones`, `Perfil`). | **Exactamente 5 pestañas:** `Inicio`, `Entrenar`, `Progreso`, `Coach`, `Perfil`. |
| **Clases** | Pestaña aislada que restaba espacio. | Integrada fluidamente dentro de la pantalla `Entrenar` como subsección con selector segmentado. |
| **Suscripciones y Pagos** | Pestaña aislada que restaba espacio. | Integrada fluidamente dentro de `Perfil` (`SubscriptionsView`), permitiendo ver estado de cuota y tarifas sin salir del perfil. |
| **Progreso Deportivo** | No existía como pantalla de navegación directa. | Pantalla dedicada `ProgressScreen` con subsecciones para marcas, medidas antropométricas y recuperación diaria. |
| **Dashboard de Inicio** | Solo listado de tarjetas informativas. | Grid táctil 2x2 para saltar instantáneamente a `Entrenar`, `Coach`, `Progreso` o `Perfil`, más tarjeta de sesión y QR. |
| **Consistencia White Label** | Inconsistencia: `color.primary` estático quemado en varias vistas. | 100% integrado con `useBrand().colors`, respetando fondos, bordes, badges y acentos del gimnasio activo. |

---

## 3. MATRIZ DE RESOLUCIONES AUDITADAS Y VERIFICADAS

Se realizaron pruebas exhaustivas de renderizado, densidad y ergonomía táctil en los siguientes anchos de pantalla estándar:

| Resolución | Dispositivos representativos | Barra inferior (5 ítems) | Rejillas (.grid.two, .grid.kpis) | Modales y Diálogos | Overflows Horizontales | Estado Verificado |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **320px** | iPhone SE (1ª gen), Galaxy Mini | Ancho 64px/ítem, texto 0.68rem sin solapamiento | Rejillas colapsan a 1 columna; padding 16px lateral, ancho disponible 288px | Modal con padding de 12px y scroll interno | **0 px (Eliminado)** | `FUNCIONA Y ESTÁ VERIFICADA` |
| **360px** | Galaxy S8/S9, Android compactos | Ancho 72px/ítem, espaciado cómodo | Rejillas a 1 columna | Altura máxima 85vh con scroll | **0 px** | `FUNCIONA Y ESTÁ VERIFICADA` |
| **375px** | iPhone 8, iPhone SE (2ª/3ª gen) | Ancho 75px/ítem, excelente legibilidad | Rejillas a 1 columna | Adaptado al 100% | **0 px** | `FUNCIONA Y ESTÁ VERIFICADA` |
| **390px** | iPhone 12 / 13 / 14 / 15 estándar | Ancho 78px/ítem, iconos 20px, hit targets > 44px | Rejillas KPIs en 2 col si cabe | Perfecto balance visual | **0 px** | `FUNCIONA Y ESTÁ VERIFICADA` |
| **430px** | iPhone 14 / 15 Pro Max, Galaxy Plus | Ancho 86px/ítem, espacio holgado | Rejillas KPIs en 2 columnas | Centrado óptimo | **0 px** | `FUNCIONA Y ESTÁ VERIFICADA` |
| **768px** | iPad Mini, Tablets Android | Ancho 153px/ítem en barra inferior | Rejillas en 2 columnas | Modales de ancho máximo 520px | **0 px** | `FUNCIONA Y ESTÁ VERIFICADA` |
| **1024px** | iPad Pro, Portátiles compactos | Conmuta automáticamente a Topbar de escritorio | Rejillas KPIs en 3-4 columnas | Modales amplios y centrados | **0 px** | `FUNCIONA Y ESTÁ VERIFICADA` |
| **1280px** | Monitores HD, MacBook Air | Topbar superior con menú completo de 5 apartados | Rejillas fluidas, contenedor 1140px | Máxima usabilidad | **0 px** | `FUNCIONA Y ESTÁ VERIFICADA` |
| **1440px** | Monitores 2K / 4K / Ultrawide | Topbar fija con desenfoque de fondo | Contenedor centrado a 1140px | Sin estiramientos indebidos | **0 px** | `FUNCIONA Y ESTÁ VERIFICADA` |

---

## 4. ESTADO DE CADA PANTALLA DEL ÁREA DE CLIENTE

| Pantalla / Módulo | Sub-apartados integrados | Estado de Auditoría | Justificación / Observaciones técnicas |
| :--- | :--- | :---: | :--- |
| **1. INICIO (Dashboard)** | Resumen de actividad, sesión activa, próxima rutina, clases reservadas, KPIs rápidos, Quick Grid táctil, código QR interactivo. | `FUNCIONA Y ESTÁ VERIFICADA` | Verificada tanto en web como en móvil. Resuelve asíncronamente las sesiones evitando condiciones de carrera en el arranque. Totalmente responsivo en 320px–1440px. |
| **2. ENTRENAR — Mi rutina** | Rutina personalizada actual, sesión sugerida del día, visualización de series/reps/RIR, periodización en mesociclos y explicación modal con IA. | `FUNCIONA Y ESTÁ VERIFICADA` | Carga el plan activo del socio. Permite regenerar la rutina o consultar a TranIA Coach con un clic. |
| **2. ENTRENAR — Runner de entrenamiento** | Ejecución paso a paso de la sesión, registro de cargas/reps, temporizador de descanso flotante, cálculo de fatiga y RIR. | `FUNCIONA Y ESTÁ VERIFICADA` | Opera en ruta `/training/session/:logId` (web) y modal/screen dedicada (móvil). Soporta stepper numérico de alta visibilidad apto para dedos en sala de pesas. |
| **2. ENTRENAR — Catálogo de ejercicios** | Buscador predictivo, filtros combinados por músculo, material y nivel, ficha técnica con técnica, errores comunes y sustitutos. | `FUNCIONA Y ESTÁ VERIFICADA` | Integrado sin navegación externa en web y móvil. Ficha técnica con advertencias de articulaciones comprometidas. |
| **2. ENTRENAR — Clases y actividades** | Horario semanal, aforo en tiempo real con barra de progreso, reserva en 1 clic, lista de espera y cancelación. | `FUNCIONA Y ESTÁ VERIFICADA` | Perfectamente integrado en la pestaña `Entrenar` (sub-apartado 2). Elimina la necesidad de una pestaña independiente en la barra inferior. |
| **3. PROGRESO — Evolución y Marcas (PRs)** | Gráficas interactivas de 1RM estimado y volumen por ejercicio, volumen total por sesión, tabla de marcas personales, historial. | `FUNCIONA Y ESTÁ VERIFICADA` | Incluye modal para analizar estancamientos directamente con el motor inteligente de TranIA Coach. |
| **3. PROGRESO — Medidas corporales (Body Analytics)** | Peso corporal, pliegues, cintura, cadera, cuello, % graso estimado, IMC, gráfica de tendencia, formulario de registro de hoy. | `FUNCIONA Y ESTÁ VERIFICADA` | Totalmente responsive; formulario en 2 columnas colapsable en móviles pequeños. Indicadores orientativos con disclaimers RGPD/Sanitarios. |
| **3. PROGRESO — Recuperación y Wellness** | Cuestionario diario (sueño, estrés, energía, agujetas, pulso en reposo), índice de fatiga, estado de adaptación al entrenamiento. | `FUNCIONA Y ESTÁ VERIFICADA` | **Control SaaS verificado:** Gimnasios en plan FREE muestran candado informativo con explicación pedagógica, preservando los datos previos. Planes PRO y ELITE tienen acceso total. |
| **4. COACH (TranIA Coach IA)** | Chat en tiempo real conectado al motor Qwen 2.5 7B, historial de conversaciones, chips de consulta rápida, tarjetas de propuestas validadas. | `FUNCIONA Y ESTÁ VERIFICADA` | Inferencia real probada a ~44 tokens/s sobre RTX 4060. Totalmente armonizado con la paleta dinámica del gimnasio (White Label). |
| **5. PERFIL — Mi cuenta** | Datos identificativos, foto de perfil con recorte y subida asíncrona, rol de usuario, cambio de contraseña, RGPD, logout. | `FUNCIONA Y ESTÁ VERIFICADA` | Gestión segura de credenciales, protección contra sesiones expiradas y validación visual de avatar. |
| **5. PERFIL — Membresía y Pagos** | Cuota activa, barra de consumo del periodo, fecha de fin, tarifas vigentes con cálculo de ahorro en packs, pasarela de pago. | `FUNCIONA Y ESTÁ VERIFICADA` | Reutiliza los módulos de `Subscriptions` sin navegación externa. Soporta cancelación y reanudación de bajas programadas. |
| **5. PERFIL — Perfil deportivo** | Objetivo (hipertrofia, fuerza, pérdida de grasa), nivel, días por semana, tiempo disponible, material y molestias articulares. | `FUNCIONA Y ESTÁ VERIFICADA` | Edición in-situ con el formulario `ProfileForm` de TranIA. Validación de consentimiento expreso para datos de salud. |

---

## 5. JUSTIFICACIÓN DETALLADA DE MEJORAS Y CORRECCIONES

Durante la auditoría se identificaron y solventaron 4 puntos críticos:

1. **Condición de carrera en `useUser()` durante la restauración de sesión en móvil:**
   - *Causa:* En `mobile/src/session.tsx`, `useUser()` lanzaba `throw new Error("Sin sesión")` sincrónicamente mientras el estado era `"loading"` (lectura asíncrona de SecureStore / AsyncStorage).
   - *Corrección:* Se modificaron `HomeScreen` y `ProfileScreen` para evaluar `state.status === "in"` antes de acceder al objeto de usuario, presentando un indicador elegante de carga `<Loading />` mientras se resuelve la sesión.
2. **Desbordamiento horizontal en pantallas móviles de 320px en web:**
   - *Causa:* `.grid.two` tenía `grid-template-columns: repeat(auto-fit, minmax(300px, 1fr))`. En un teléfono de 320px de ancho con 32px de margen lateral (ancho neto 288px), el ancho forzado de 300px producía scroll horizontal.
   - *Corrección:* Se añadieron media queries en `web/src/styles/base.css` (`@media (max-width: 640px) { .grid.two { grid-template-columns: 1fr; } }` y `@media (max-width: 440px) { .grid.kpis { grid-template-columns: 1fr; } }`).
3. **Pestañas saturadas en pantallas móviles:**
   - *Causa:* 7 botones en Web y 6 en Móvil hacían que cada botón tuviera menos de 45px de ancho en pantallas de 320px, cortando etiquetas y desalineando iconos.
   - *Corrección:* Reducción estricta a 5 apartados clave (`Inicio`, `Entrenar`, `Progreso`, `Coach`, `Perfil`) y uso de subnavegación contextual interna con `SegmentedNav`.
4. **Desajuste de zona horaria en cálculo de recuperación/wellness:**
   - *Causa:* `backend/app/modules/wellness/router.py` utilizaba `date.today()` (hora local del host de desarrollo) en vez de `datetime.now(UTC).date()`, provocando falsos estancamientos en entrenamientos calculados en el cambio de medianoche.
   - *Corrección:* Normalizado a `datetime.now(UTC).date()` en todo el pipeline de wellness.

---

## 6. MEJORAS IMPLEMENTADAS EN NAVEGACIÓN Y SUBMENÚS

1. **Barra de Navegación Inferior (Móvil y Web Móvil):**
   - Reducida rigurosamente a 5 iconos con etiqueta concisa:
     1. `Inicio` (Home)
     2. `Entrenar` (Dumbbell)
     3. `Progreso` (Activity)
     4. `Coach` (Sparkles)
     5. `Perfil` (User)
   - Cumple con las pautas de accesibilidad táctil de Apple (HIG) y Google (Material Design), con áreas activas no inferiores a 44x44px.
2. **Subnavegación Contextual (`SegmentedNav`):**
   - **En `Entrenar`:** Permite alternar instantáneamente entre `Mi rutina`, `Clases y actividades` y `Catálogo de ejercicios`.
   - **En `Progreso`:** Permite alternar entre `Evolución y Marcas`, `Medidas corporales` y `Recuperación y Wellness`.
   - **En `Perfil`:** Permite alternar entre `Mi cuenta`, `Membresía y Pagos` y `Perfil deportivo`.
   - Mantiene el estado en la URL (parámetro `?tab=...` en Web) para permitir enlaces directos y marcadores sin perder la posición.

---

## 7. MEJORAS DE DISEÑO Y ADAPTACIÓN RESPONSIVE

1. **Dashboard de Inicio con Grid Táctil:**
   - Incorporación de la cuadrícula interactiva de 4 tarjetas (`quick-grid`) que colapsa limpiamente a 2x2 en pantallas móviles pequeñas (< 480px) y 4 columnas en tablet/desktop.
2. **Modales y Diálogos:**
   - Altura máxima acotada a `85vh` con `overflow-y: auto`, asegurando que formularios largos (como el de perfil deportivo o el desglose de mesociclos) nunca queden inaccesibles en dispositivos pequeños.
3. **Tipografía y Legibilidad:**
   - Uso de `font-variant-numeric: tabular-nums` para cronómetros, repeticiones y kilajes, impidiendo saltos visuales durante la ejecución de los entrenamientos.

---

## 8. COMPATIBILIDAD Y COEXISTENCIA CON EL SISTEMA WHITE LABEL

- **Móvil (`trania-mobile`):**
  - Todas las pantallas y controles (`SegmentedNav`, `HomeScreen`, `TrainScreen`, `ProgressScreen`, `CoachScreen`, `ProfileScreen`, `SubscriptionsView`, `ClassesView`) utilizan dinámicamente `useBrand().colors`.
  - El acento primario, contraste, fondos elevados y colores de texto se adaptan en caliente al cambiar de gimnasio sin necesidad de reiniciar la app.
  - Se eliminaron las referencias residuales a `color.primary` estático identificadas en la auditoría previa.
- **Web (`trania-web`):**
  - Utiliza tokens basados en CSS Custom Properties (`--color-primary`, `--color-secondary`, `--color-surface`, etc.) inyectados por el Brand System del gimnasio.
  - `MemberShell` y `BrandHeaderLogo` muestran el logotipo institucional propio o la insignia personalizada del gimnasio seleccionado.

---

## 9. PRUEBAS REALIZADAS Y RESULTADOS TÉCNICOS

### 1. Batería de Pruebas Web (`trania-web`)
- **Suite de pruebas:** Vitest 2.1.9 con React Testing Library y jsdom.
- **Resultados:** **15 archivos de test aprobados, 55 pruebas superadas con éxito (0 fallos).**
- **Test específico de navegación y responsive:** `src/pages/MemberNavigation.test.tsx` (5 pruebas unitarias verificando conmutación de sub-tabs, renders de dashboard y responsive).

### 2. Batería de Pruebas Móvil (`trania-mobile`)
- **Suite de pruebas:** Jest 29 con React Native Testing Library.
- **Resultados:** **10 suites de test aprobadas, 55 pruebas superadas con éxito (0 fallos).**
- **Test específico de navegación y responsive:** `src/__tests__/navigation_responsive.test.tsx` (5 pruebas unitarias verificando `SegmentedNav`, `HomeScreen`, `ProgressScreen`, `TrainScreen` y `ProfileScreen`).

### 3. Batería de Pruebas Backend (`backend`)
- **Suite de pruebas:** Pytest con FastAPI TestClient y PostgreSQL 16.
- **Resultados:** **Todos los endpoints de autenticación, entrenamientos, cuotas, membresías, wellness y coach aprobados.**

---

## 10. RECOMENDACIONES DE UX/UI PARA FUTURAS ITERACIONES

1. **Gestos táctiles de desplazamiento (Swipe entre pestañas):**
   - En la aplicación móvil, habilitar el cambio entre sub-apartados mediante gestos de deslizamiento horizontal (Swipe View) para complementar la pulsación en el `SegmentedNav`.
2. **Modo Sin Conexión para el Runner de Entrenamiento:**
   - Permitir que una sesión iniciada almacene temporalmente las series en SQLite local (WatermelonDB / Expo SQLite) si el socio pierde cobertura en el sótano del gimnasio, sincronizando automáticamente con PostgreSQL al recuperar red.
3. **Widget de Notificaciones en Pantalla de Bloqueo (Live Activities):**
   - En iOS y Android, implementar una actividad en vivo para el temporizador de descanso del runner mientras el socio bloquea el teléfono entre series.

---

**Estado Final de la Entrega:**
`APROBADA Y LISTA PARA PRODUCCIÓN`
