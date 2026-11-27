# Qué falta para publicar TranIA al público

Revisión del 26-nov-2026, actualizada el 27-nov tras integrar la rama `versio2parts` (apps separadas, salud, recuperación de contraseña por SMTP). Hecha sobre el código y la documentación del repositorio. **Veredicto: la app está lista para un piloto cerrado, pero no para abrirla al público general todavía.** Hay cinco bloqueantes (sección 1). Lo que no he podido comprobar (infraestructura real, cuentas de tienda, datos legales) lo marco como «decisión tuya».

Prioridad: **P0** = bloquea publicar · **P1** = hazlo antes del lanzamiento o en las primeras semanas · **P2** = mejora.

## 0. Resumen

| # | Bloqueante | Estado |
|---|---|---|
| 1 | Datos del titular y revisión jurídica de los textos legales | Textos escritos; faltan tus datos y la revisión (sección 2) |
| 2 | Recuperación de contraseña y correo transaccional | **Hecho en código (SMTP); falta configurarlo en producción** (sección 3) y verificar el email al registrarse |
| 3 | Copias de seguridad y restauración probada | **No hay nada configurado en el repositorio** |
| 4 | Dominio propio de producción (hoy `jaumetur.es/trania`) | Pendiente de decisión |
| 5 | Cuentas de las tiendas (Apple/Google) + build firmada | Ruta recomendada: Capacitor sobre la PWA (`docs/APPS.md`); no hay proyectos nativos ni firma (sección 5) |

## 1. Hecho en esta entrega

- **Documentos legales públicos** (web, sin iniciar sesión): `/terminos`, `/privacidad`, `/seguridad-datos`, `/encargo-tratamiento` (contrato art. 28 RGPD para gimnasios). Enlazados desde la portada, el registro, la activación de invitaciones, «Mi cuenta» y el móvil (que los abre en el navegador integrado).
- **Aceptación registrada**: casilla obligatoria al crear cuenta y al activar una invitación (web y móvil). El servidor rechaza el alta sin ella (422) y guarda la **fecha y la versión** aceptadas (`users.terms_accepted_at`, `users.terms_version`; migración 0025).
- **Eliminación de la cuenta desde la app** (requisito de Apple y Google): web (tu foto → «Mi cuenta») y móvil (Perfil → «Privacidad y cuenta»), con confirmación escrita. Usa el endpoint de supresión que ya existía (`POST /me/anonymize`).
- **Descarga de datos** (portabilidad): ya existía en la web; añadida al móvil.
- **Arreglos detectados al revisar**: la activación de invitaciones y su redirección fallaban bajo la ruta `/trania` (usaban `window.location.pathname`).

### Integración del 27-nov (revisión de lo del 26-nov 15–20 h)

- **Producción estaba a medias desde las 16:35 del 26-nov**: la web nueva se publicó pero la API no, porque `alembic upgrade head` fallaba (`column "weekday" already exists`). Causa: la rama `versio2parts` numeró sus migraciones 0024-0026 y al fusionar se renumeraron las ya desplegadas (0024 `session_weekday`, 0025 `terms_acceptance`), que producción ya había aplicado con esos ids. Corregido: las dos desplegadas conservan su id y las de la otra rama pasan a 0026-0028; el head sigue siendo 0029. `backend/tests/test_migrations_chain.py` impide repetirlo (una sola cabeza, cadena lineal y ids desplegados fijados).
- **Despliegue**: la web ya no se publica si falla la API (`needs: deploy-backend`).
- La ruta `PUT /workout-plans/{id}/sessions/order` (reordenar días) quedaba tapada por `/sessions/{session_id}` (422): se declara antes.
- Las altas en los tests de la otra rama no enviaban `accept_terms`: corregido.
- Recuperación de contraseña: el correo sale en segundo plano (si no, el tiempo de respuesta delata qué correos existen) y la caducidad del token ya no depende de la zona horaria de la sesión de la BD.
- Textos legales actualizados (versión 2026-11-27) con los datos de salud de Apple Salud/Health Connect, los objetivos de nutrición y la recuperación de contraseña.
- Eliminado `nextSession.ts` (web y móvil): duplicaba `pickHomeSession`; sus casos de prueba pasaron a `schedule.test`.
- **Panel de la plataforma** (SUPERADMIN sin gimnasio elegido): visitas a la web, usuarios nuevos y activos, entrenos, rutinas y gimnasios por plan (`GET /platform/summary`, solo agregados). Las visitas salen de un contador diario **anónimo** (`POST /public/visit`, tabla `site_visits` con solo día y número; sin cookies ni IP; respeta «No rastrear»; excluye robots y el panel de administración). La política de privacidad lo declara (versión `2026-11-27.2`).
- **Portada pública rediseñada**: titular, demostración tocable de la tabla de series, tres funciones con su ilustración, «con gimnasio o sin él», pasos, preguntas frecuentes y enlaces legales. «Crear mi cuenta» abre el alta directamente.

## 2. Legal y protección de datos (RGPD / LOPDGDD / LSSI-CE)

| Prio | Qué | Quién |
|---|---|---|
| **P0** | **Completar los datos del titular** en `web/src/legal/entity.ts` (razón social, NIF, domicilio, registro, emails, hosting, proveedores). Mientras queden marcadores `[…]`, las páginas muestran un aviso de «Borrador» y los resaltan en amarillo. | Tú |
| **P0** | **Revisión por un abogado** de los cuatro textos. Son una base razonable para España/UE, pero no son asesoramiento jurídico. Puntos a validar: edad mínima (14 con autorización), desistimiento, limitación de responsabilidad, plazos de conservación, reparto responsable/encargado. | Tú |
| **P0** | **Contrato de encargo con cada gimnasio**: el texto existe; falta que lo **acepten** al contratar (hoy no hay casilla en el alta de gimnasio) y archivar la aceptación. | Yo (si quieres) + tú |
| **P0** | **Contratos de encargo con tus proveedores** (hosting, Stripe, email) y completar la lista de subencargados. | Tú |
| P1 | **Registro de actividades de tratamiento** (art. 30 RGPD) y **evaluación de impacto** (art. 35): tratas datos de salud a escala creciente; lo habitual es que haga falta. Valora designar un DPD. | Tú / asesor |
| P1 | **Política de conservación**: los textos dicen qué se conserva y cuánto, pero **no hay tarea automática que purgue** registros de auditoría/sesiones ni datos bloqueados. Definir plazos y programarla. | Yo + tú |
| P1 | **Re-aceptación cuando cambien los textos**: la versión se guarda por usuario, pero aún no se vuelve a pedir al cambiar `LEGAL_VERSION`. Subirla en 3 sitios: `web/src/legal/entity.ts`, `mobile/src/lib/legal.ts`, `backend/app/core/legal.py`. | Yo |
| P1 | **Facturación**: la app emite facturas. Si las usan gimnasios españoles, el software de facturación debe cumplir el Reglamento de sistemas de facturación (**Veri*Factu**, Real Decreto 1007/2023), con plazos de entrada en vigor ya prorrogados (confírmalos con tu asesor; según lo último que conozco, enero/julio de 2027). Decide si TranIA emite facturas o solo recibos. | Tú / asesor |
| P1 | **Procedimiento de brechas** (72 h a la AEPD): está descrito en la web, falta un protocolo interno (quién, cómo, plantillas). | Tú |
| P2 | Cookies: hoy solo hay almacenamiento estrictamente necesario y no hay analítica, así que no hace falta banner. **Si añades analítica o Sentry con datos personales, revisa la política y pide consentimiento.** | Tú |
| P2 | Aviso/limitación sanitaria: las reglas de rutinas «no están validadas por un especialista en ciencias del deporte» (`docs/INTELLIGENCE.md`). Antes de publicar, que las revise un profesional titulado. | Tú |

## 3. Cuentas, correo y acceso

| Prio | Qué | Detalle |
|---|---|---|
| **P0** | **Configurar el correo en producción** | El flujo «He olvidado mi contraseña» existe (web `/reset-password`, `POST /auth/password-reset/request|confirm`, token de un solo uso, hash, 30 min, cierra sesiones, aviso de cambio). Sin `TRANIA_SMTP_*` responde 503. Falta: contratar un proveedor SMTP (con SPF/DKIM/DMARC), poner `TRANIA_SMTP_HOST/USER/PASSWORD/FROM` en `/opt/trania/.env` y **`TRANIA_APP_BASE_URL` con la ruta completa** (hoy `https://jaumetur.es/trania`: si falta `/trania`, el enlace del correo da 404). Añadir el proveedor a la lista de subencargados. La app móvil Expo no tiene pantalla de recuperación (solo la web). Las invitaciones siguen devolviendo el enlace al administrador en vez de enviarlo por correo. |
| P1 | **Verificación de email** | Hoy cualquiera puede registrarse con un email ajeno. Necesario también para evitar cuentas basura. |
| P1 | **Anti-abuso en el registro** | `/auth/register` no tiene límite de intentos ni captcha. |
| P1 | **Límites y revocación compartidos** | El límite de intentos de login y la lista de JWT revocados viven **en memoria de cada proceso**: con 2 workers (la configuración objetivo) el límite se duplica y un cierre de sesión puede no revocar en el otro worker; se pierden al reiniciar. Pasarlos a Redis o a la base de datos. Además, la IP se toma de `X-Forwarded-For` sin comprobar que venga del proxy: configura nginx para sobrescribirla. |
| P1 | **2FA para administradores** | Un administrador gestiona datos de salud de todos sus socios. |
| P2 | Política de contraseñas ya exige 12 caracteres; añadir comprobación contra contraseñas filtradas. |

## 4. Infraestructura y operación

| Prio | Qué | Detalle |
|---|---|---|
| **P0** | **Copias de seguridad** | No hay nada en el repositorio (ni `pg_dump`, ni retención, ni cifrado). Define frecuencia, retención, copia fuera del servidor y **prueba de restauración**. Incluye las fotos de perfil (`TRANIA_MEDIA_DIR`). |
| **P0** | **Dominio propio** | Hoy se sirve en `jaumetur.es/trania`: ficha de tienda, correo, cookies y la PWA quedan atados a un dominio ajeno a la marca, y hay enlaces del backend que asumen la raíz (`/activate?token=…`). Elige dominio y sirve la app en la raíz. |
| P1 | **Monitorización y errores** | Sin Sentry/alertas ni métricas. Añade control de disponibilidad, alertas y captura de errores (en región UE; revisa la privacidad). |
| P1 | **Entorno de pruebas (staging)** separado y migraciones probadas antes de producción. |
| P1 | **Producción real**: `TRANIA_ENV=production`, `TRANIA_JWT_SECRET` ≥ 32 caracteres, `TRANIA_PAYMENT_PROVIDER=stripe` con claves y webhook en modo real, `TRANIA_CORS_ORIGINS` solo con tu dominio, HTTPS con HSTS, cabeceras de seguridad también en el servidor estático. |
| P1 | **Capacidad**: el informe de producción lo marca como **estimación, no medida**. Haz una prueba de carga antes de un lanzamiento con tráfico. |
| P1 | **Cifrado en reposo** de los datos corporales (pendiente en `docs/SECURITY.md`) y del disco/volúmenes; actualiza `EXTRA_SECURITY_MEASURES` en `entity.ts` solo con lo que de verdad apliques. |
| P2 | Dependencias: activar Dependabot / `npm audit` / `pip-audit` en CI. Pentest externo antes de abrir al público. |
| P2 | Soporte: buzón, tiempos de respuesta y página de ayuda. |

## 5. Publicación en tiendas

Hay dos rutas (ver `docs/APPS.md`): **Capacitor sobre la PWA** (recomendada: un solo código para web, tiendas y trabajadores; solo existe `web/capacitor.config.ts`, sin proyectos nativos) y la app **Expo** de `mobile/` (solo socios, con Apple Salud/Health Connect). Decide cuál se publica; la declaración de datos de salud (`docs/HEALTH_DATA_DECLARATION.md`) está escrita para Expo. **Ninguna se ha probado nunca en un dispositivo ni emulador**: solo con tests. Hazlo antes de nada.

| Prio | Qué |
|---|---|
| **P0** | Cuentas de desarrollador (Apple, 99 $/año; Google Play, 25 $ una vez) a nombre de la entidad titular. |
| **P0** | **Configuración de compilación**: con Expo no hay `eas.json`, ni `extra.eas.projectId`, ni `ios.buildNumber`/`android.versionCode`; con Capacitor no se han añadido las dependencias ni `cap add`. Los identificadores (`tech.trania.app` en Expo, `com.trania.app` en Capacitor: unifícalos) deben corresponder a un dominio que controles. La app de escritorio (`desktop/`, Electron) no está firmada (SmartScreen avisará). |
| **P0** | Probar en dispositivos reales: tema oscuro, teclado, notificaciones locales del descanso (falta el plugin `expo-notifications` en `app.json`; comprueba el permiso de notificaciones en Android 13+), cámara/fotos, modo segundo plano. El icono de la app también requiere compilar. |
| **P0** | **URL de política de privacidad** (ya existe `/privacidad`, cuando tenga dominio y datos reales) y de soporte. |
| **P0** | **Eliminación de cuenta dentro de la app**: hecho (web y Expo). |
| **P0** | **Datos de salud**: completar los `[COMPLETAR]` de `docs/HEALTH_DATA_DECLARATION.md` (formularios de Apple y Google y cuenta de demostración) y confirmar el cifrado en reposo. |
| P1 | Fichas: nombre, descripción, capturas (móvil y tableta), icono, categoría (Salud y forma física), clasificación por edad. |
| P1 | **Apple**: etiquetas de privacidad (App Privacy), cuenta de demostración para la revisión, y explicar que las membresías son servicios físicos (no requieren compra dentro de la app). Si más adelante vendes funciones digitales a particulares, entran en la compra integrada. |
| P1 | **Google Play**: formulario de **Seguridad de los datos**, declaración de **apps de salud**, público objetivo y política de contenido. |
| P2 | Pantalla de bienvenida/splash y capturas con datos reales. |

## 6. Producto y calidad

| Prio | Qué |
|---|---|
| P1 | **Accesibilidad**: auditoría WCAG 2.1 AA (contraste, foco, lector de pantalla) en web y móvil; hay buena base de etiquetas ARIA. |
| P1 | **Contenido**: la biblioteca tiene 53 ejercicios **sin imagen ni vídeo**; los usuarios nuevos lo notarán. |
| P1 | **Onboarding y vacíos**: probar el primer uso completo (cuenta nueva sin gimnasio, con gimnasio, con invitación) en móvil real. |
| P2 | Idiomas: solo español. Páginas de aterrizaje y SEO (ahora la portada es mínima). |
| P2 | Medición de producto más allá del contador anónimo de visitas (usuarios únicos, embudos, orígenes): exigiría consentimiento o una herramienta que no use identificadores. |

## 7. Cómo completar y mantener los textos legales

1. Edita `web/src/legal/entity.ts`: `ENTITY` (titular y contactos), `SUBPROCESSORS` (proveedores reales), `DPO` (si hay) y, si procede, `EXTRA_SECURITY_MEASURES` (solo medidas que de verdad apliques).
2. Comprueba la web en `/terminos`, `/privacidad`, `/seguridad-datos` y `/encargo-tratamiento`: el aviso de «Borrador» desaparece cuando no queda ningún marcador.
3. Revisión jurídica. Si cambias el contenido, sube `LEGAL_VERSION` y `LEGAL_DATE_LABEL` y la misma versión en `mobile/src/lib/legal.ts` y `backend/app/core/legal.py` (un test del backend comprueba que las tres coinciden).
4. Los textos solo afirman medidas de seguridad que están implementadas; si implementas más (copias cifradas, 2FA…), añádelas.
