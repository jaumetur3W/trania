# Qué falta para publicar TranIA al público

Revisión del 26-nov-2026 hecha sobre el código y la documentación del repositorio. **Veredicto: la app está lista para un piloto cerrado, pero no para abrirla al público general todavía.** Hay cinco bloqueantes (sección 1). Lo que no he podido comprobar (infraestructura real, cuentas de tienda, datos legales) lo marco como «decisión tuya».

Prioridad: **P0** = bloquea publicar · **P1** = hazlo antes del lanzamiento o en las primeras semanas · **P2** = mejora.

## 0. Resumen

| # | Bloqueante | Estado |
|---|---|---|
| 1 | Datos del titular y revisión jurídica de los textos legales | Textos escritos; faltan tus datos y la revisión (sección 2) |
| 2 | Recuperación de contraseña y correo transaccional | **No existe** (no hay envío de emails en el backend) |
| 3 | Copias de seguridad y restauración probada | **No hay nada configurado en el repositorio** |
| 4 | Dominio propio de producción (hoy `jaumetur.es/trania`) | Pendiente de decisión |
| 5 | Registro y cuentas de las tiendas (Apple/Google) + build firmada | Sin configurar (`eas.json`, firma, fichas) |

## 1. Hecho en esta entrega

- **Documentos legales públicos** (web, sin iniciar sesión): `/terminos`, `/privacidad`, `/seguridad-datos`, `/encargo-tratamiento` (contrato art. 28 RGPD para gimnasios). Enlazados desde la portada, el registro, la activación de invitaciones, «Mi cuenta» y el móvil (que los abre en el navegador integrado).
- **Aceptación registrada**: casilla obligatoria al crear cuenta y al activar una invitación (web y móvil). El servidor rechaza el alta sin ella (422) y guarda la **fecha y la versión** aceptadas (`users.terms_accepted_at`, `users.terms_version`; migración 0025).
- **Eliminación de la cuenta desde la app** (requisito de Apple y Google): web (tu foto → «Mi cuenta») y móvil (Perfil → «Privacidad y cuenta»), con confirmación escrita. Usa el endpoint de supresión que ya existía (`POST /me/anonymize`).
- **Descarga de datos** (portabilidad): ya existía en la web; añadida al móvil.
- **Arreglos detectados al revisar**: la activación de invitaciones y su redirección fallaban bajo la ruta `/trania` (usaban `window.location.pathname`).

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
| **P0** | **«He olvidado mi contraseña»** | No existe flujo de recuperación para el usuario final. El backend **no envía ningún correo** (las invitaciones solo devuelven un enlace que copia el administrador). Hace falta un proveedor de email transaccional (con SPF/DKIM/DMARC), plantillas y los endpoints de solicitud/restablecimiento con token de un solo uso y caducidad. |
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

La app móvil **no se ha probado nunca en un dispositivo ni emulador**: solo con tests. Hazlo antes de nada.

| Prio | Qué |
|---|---|
| **P0** | Cuentas de desarrollador (Apple, 99 $/año; Google Play, 25 $ una vez) a nombre de la entidad titular. |
| **P0** | **Configuración de compilación**: no hay `eas.json`, ni `extra.eas.projectId`, ni versión de compilación (`ios.buildNumber`, `android.versionCode`). Los identificadores `tech.trania.app` deben corresponder a un dominio que controles. |
| **P0** | Probar en dispositivos reales: tema oscuro, teclado, notificaciones locales del descanso (falta el plugin `expo-notifications` en `app.json`; comprueba el permiso de notificaciones en Android 13+), cámara/fotos, modo segundo plano. El icono de la app también requiere compilar. |
| **P0** | **URL de política de privacidad** (ya existe `/privacidad`, cuando tenga dominio y datos reales) y de soporte. |
| **P0** | **Eliminación de cuenta dentro de la app**: hecho. |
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
| P2 | Medición de producto (con consentimiento si es analítica no esencial). |

## 7. Cómo completar y mantener los textos legales

1. Edita `web/src/legal/entity.ts`: `ENTITY` (titular y contactos), `SUBPROCESSORS` (proveedores reales), `DPO` (si hay) y, si procede, `EXTRA_SECURITY_MEASURES` (solo medidas que de verdad apliques).
2. Comprueba la web en `/terminos`, `/privacidad`, `/seguridad-datos` y `/encargo-tratamiento`: el aviso de «Borrador» desaparece cuando no queda ningún marcador.
3. Revisión jurídica. Si cambias el contenido, sube `LEGAL_VERSION` y `LEGAL_DATE_LABEL` y la misma versión en `mobile/src/lib/legal.ts` y `backend/app/core/legal.py` (un test del backend comprueba que las tres coinciden).
4. Los textos solo afirman medidas de seguridad que están implementadas; si implementas más (copias cifradas, 2FA…), añádelas.
