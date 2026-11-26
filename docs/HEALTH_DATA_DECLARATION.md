# Declaración de uso de datos de salud (Apple Salud y Health Connect)

Documento de trabajo para completar los formularios de **App Store Connect** y **Google Play Console** y la política de
privacidad. Describe lo que el código **hace hoy**; si cambias el comportamiento, actualiza este documento antes de
enviar una nueva versión. Lo marcado **[COMPLETAR]** depende de datos que no están en el repositorio (entidad legal,
URL de la política, correo de contacto, región de alojamiento).

Última revisión: 2026-11-24 · Código de referencia: `backend/app/modules/healthsync/`, `mobile/src/lib/health/`.

---

## 1. Qué datos se leen y para qué

Solo **lectura**: TranIA nunca escribe en Apple Salud ni en Health Connect. Cada categoría es opcional, se activa por
separado dentro de la app y se puede desactivar en cualquier momento.

| Categoría (en TranIA) | Dato | Apple Salud (permiso de lectura) | Health Connect (permiso Android) | Para qué se usa |
|---|---|---|---|---|
| Composición corporal | Peso | `Weight` | `READ_WEIGHT` | Evolución de peso y feedback hacia su objetivo (`/me/body-summary`) |
| | % graso | `BodyFatPercentage` | `READ_BODY_FAT` | Idem |
| | Masa magra | `LeanBodyMass` | `READ_LEAN_BODY_MASS` | Seguimiento de composición |
| Sueño y recuperación | Horas de sueño | `SleepAnalysis` | `READ_SLEEP` | Puntuación de recuperación diaria (30 %) |
| | Pulso en reposo | `RestingHeartRate` | `READ_RESTING_HEART_RATE` | Penaliza la recuperación si sube sobre su media |
| | Variabilidad (HRV) | `HeartRateVariability` | `READ_HEART_RATE_VARIABILITY` | Penaliza la recuperación si baja respecto a su propia mediana |
| Actividad diaria | Pasos | `StepCount` | `READ_STEPS` | Contexto de actividad |
| | Calorías activas | `ActiveEnergyBurned` | `READ_ACTIVE_CALORIES_BURNED` | Idem |
| Nutrición | Calorías, proteína, carbohidratos, grasa, fibra | `EnergyConsumed`, `Protein`, `Carbohydrates`, `FatTotal`, `Fiber` | `READ_NUTRITION` | Adherencia a su objetivo de dieta |
| | Agua | `Water` | `READ_HYDRATION` | Idem |

Los datos se agregan **por día** en el móvil antes de enviarse (no se envían lecturas individuales, ritmo cardiaco
continuo, ubicación ni rutas). Qué hace el producto con ellos: ajustar la recomendación diaria de entrenamiento y mostrar
tendencias al socio y a su entrenador. Son indicadores orientativos, **no diagnóstico médico**.

**No se hace:** publicidad, perfilado comercial, venta o cesión a terceros, entrenamiento de modelos de IA con estos datos,
ni uso para decisiones de crédito, seguros o empleo.

## 2. Quién puede ver los datos

- El **socio** (siempre).
- Su **entrenador asignado** y los **administradores del gimnasio** al que pertenece (lectura de resumen y datos; el
  entrenador puede fijar objetivos de nutrición). Un gimnasio nunca ve datos de otro.
- El **personal de soporte de TranIA** solo si el socio lo solicita (no hay acceso rutinario). **[COMPLETAR: confirma que es así en vuestra operativa]**
- Nadie más; no hay terceros, SDK de analítica ni de publicidad que reciban estos datos.

Mínimo privilegio y trazabilidad: toda lectura/escritura queda auditada (qué acción, quién y cuándo; **nunca los valores**).

## 3. Consentimiento, control y borrado

- **Doble consentimiento explícito:** (1) tratamiento de datos de salud al crear el perfil deportivo (`health_data_consent_at`)
  y (2) consentimiento **por categoría** antes de la primera lectura (`PUT /me/health/consents/{categoría}`). Sin él, el
  backend rechaza los datos aunque el móvil los envíe.
- **Revocar** una categoría (`DELETE /me/health/consents/{categoría}`) **borra** las lecturas importadas de esa categoría.
- **Portabilidad** (RGPD art. 20): la exportación del socio incluye `health_samples`.
- **Supresión** (RGPD art. 17): la anonimización del socio elimina lecturas, consentimientos y objetivos de nutrición.
- **Retención:** mientras el socio mantenga la cuenta y la categoría activa. **[COMPLETAR: plazo tras la baja si lo fijáis]**
- Cifrado en tránsito (HTTPS, responsabilidad del despliegue) y aislamiento por gimnasio en base de datos. El cifrado en
  reposo depende del proveedor de base de datos **[COMPLETAR: confirma en producción]**. Ver también `docs/SECURITY.md`.

---

## 4. Apple App Store

### 4.1 App Privacy («etiquetas de privacidad»)
Declara, para **todas** las filas, *vinculado a la identidad del usuario* = **Sí**, *se usa para rastreo* = **No**,
finalidad = **Funcionalidad de la app**:

| Tipo de dato | Recoger |
|---|---|
| Salud y forma física → **Salud** (peso, % graso, masa magra, sueño, FC en reposo, HRV, nutrición) | Sí |
| Salud y forma física → **Forma física** (pasos, calorías activas, entrenamientos registrados en TranIA) | Sí |
| Información de contacto (nombre, correo), Identificadores (ID de usuario) | Sí (cuenta, ya declarados) |

### 4.2 Capacidad HealthKit
- Activa la capacidad **HealthKit** en el App ID (el plugin `react-native-health` añade el entitlement
  `com.apple.developer.healthkit` al hacer *prebuild*).
- Textos de `Info.plist` (ya en `mobile/app.json`): `NSHealthShareUsageDescription` y `NSHealthUpdateUsageDescription`.
  Revísalos: deben decir **por qué** y **qué** se lee. No se solicita acceso de escritura real.

### 4.3 Notas para App Review (pegar en «Notas de revisión»)
> TranIA es la app de socios de gimnasios. Si el usuario lo activa, lee de Apple Salud (solo lectura) peso, % graso, masa
> magra, sueño, pulso en reposo, HRV, pasos, calorías activas y nutrición, para calcular su puntuación de recuperación
> diaria, mostrar su evolución y su adherencia a la dieta. Cada categoría se activa por separado en Perfil → Perfil
> deportivo → «Dispositivos y apps de salud» y se puede desactivar en cualquier momento, lo que borra lo importado de
> esa categoría. Los datos solo los ven el usuario y su entrenador/gimnasio. No se usan para publicidad, no se
> comparten con terceros y no se almacenan en iCloud. Los valores son orientativos y no constituyen diagnóstico
> (App Review Guidelines 5.1.3). Cuenta de prueba: **[COMPLETAR: usuario y contraseña de un socio de demo con datos]**.

Cumplimiento 5.1.3: sin publicidad ni minería de datos; sin guardar datos de salud en iCloud; política de privacidad que
explica el uso; el usuario controla qué se comparte.

---

## 5. Google Play

### 5.1 Declaración de permisos de Health Connect (Play Console → Contenido de la app)
Debes justificar **cada** permiso de la tabla de la sección 1. Plantilla (sustituye el dato):

> **Permiso:** `READ_SLEEP`. **Funcionalidad:** puntuación de recuperación diaria. **Por qué es necesario:** la duración
> del sueño es el factor de mayor peso (30 %) de la recomendación de intensidad del día; sin él el usuario tendría que
> introducirlo a mano. **Alternativa menos intrusiva:** el usuario puede registrarlo manualmente; la app funciona sin el
> permiso. **Datos agregados por día; no se comparten con terceros ni se usan para publicidad.**

Pide solo lo que usas. Si decides no ofrecer una categoría (p. ej. nutrición), elimina su permiso de
`mobile/app.json` (`android.permissions`) y del adaptador, o Google lo rechazará por permisos sin uso.

### 5.2 Seguridad de los datos (Data safety)
| Pregunta | Respuesta |
|---|---|
| ¿Recoge datos? | Sí |
| Salud y forma física → Información de salud; Información sobre actividad física | Recogidos; **no** compartidos con terceros |
| ¿Se cifran en tránsito? | Sí |
| ¿Puede el usuario pedir su eliminación? | Sí (desactivar categoría en la app; supresión de cuenta) **[COMPLETAR: URL de solicitud de borrado]** |
| Finalidad | Funcionalidad de la app |
| ¿Se usan para publicidad o personalización de anuncios? | No |

### 5.3 Uso limitado (Health Connect data policy)
Los datos de Health Connect solo se usan para la funcionalidad visible al usuario; no se transfieren a corredores de
datos, anunciantes ni plataformas de publicidad; no se usan para publicidad personalizada; ningún humano los lee salvo
consentimiento expreso, por seguridad, obligación legal o datos agregados/anonimizados.
La pantalla de justificación de permisos (`ACTION_SHOW_PERMISSIONS_RATIONALE`) la registra el plugin
`expo-health-connect`; debe mostrar o enlazar el texto de la sección 6.

### 5.4 Requisitos de la ficha
Política de privacidad pública (URL) enlazada en la ficha y dentro de la app; declaración de *app de salud* si Play lo
solicita; `minSdk 26` y Health Connect instalado (integrado desde Android 14).

---

## 6. Texto para la política de privacidad (sección «Datos de salud»)

> **Datos de salud de Apple Salud y Health Connect.** Si lo activas, TranIA lee desde Apple Salud (iPhone) o Health
> Connect (Android) tu peso, porcentaje de grasa, masa magra, horas de sueño, pulso en reposo, variabilidad de la
> frecuencia cardiaca, pasos, calorías activas y, si lo permites, tus datos de nutrición (por ejemplo los que llegan de
> MyFitnessPal o Cronometer). Solo lectura: TranIA no escribe en tu salud. Recibimos un valor por día y tipo de dato.
>
> **Para qué.** Calcular tu recuperación diaria, mostrar tu evolución y tu adherencia a la dieta, y que tu entrenador
> pueda ajustar tu plan. Son indicadores orientativos y no sustituyen el consejo de un profesional sanitario.
>
> **Base legal.** Tu consentimiento explícito (art. 9.2.a RGPD), que das por separado para cada categoría y puedes
> retirar cuando quieras desde Perfil → Perfil deportivo → Dispositivos y apps de salud. Al retirarlo borramos lo
> importado de esa categoría.
>
> **Quién los ve.** Tú, tu entrenador y los administradores de tu gimnasio. No los vendemos, no los usamos para
> publicidad ni para entrenar modelos de IA, y no los compartimos con terceros ajenos al servicio.
>
> **Tus derechos.** Acceso, portabilidad, rectificación, supresión, limitación y oposición escribiendo a
> **[COMPLETAR: correo del DPO o contacto]**. Responsable del tratamiento: **[COMPLETAR: gimnasio y/o entidad legal]**;
> TranIA actúa como encargado del tratamiento del gimnasio. Alojamiento: **[COMPLETAR: región/proveedor]**.
> Conservación: mientras tengas la cuenta y la categoría activa **[COMPLETAR: plazo tras la baja]**.

---

## 7. Lista de comprobación antes de enviar

- [ ] Completar todos los **[COMPLETAR]** y publicar la política de privacidad en una URL pública.
- [ ] Cuenta de revisión de socio con perfil deportivo, consentimientos y datos de ejemplo para Apple y Google.
- [ ] Capturas/vídeo corto del flujo de consentimiento y de la pantalla «Dispositivos y apps de salud» (Google suele pedirlo).
- [ ] `npx expo prebuild` y *development build* en un iPhone y un Android reales; verificar que el sistema muestra el
      diálogo de permisos con vuestros textos y que **denegar** un permiso no rompe la sincronización.
- [ ] Quitar de `app.json` cualquier permiso cuyo dato no se lea.
- [ ] Confirmar la sección 2 (soporte) y el cifrado en reposo en producción.

*No es asesoramiento jurídico: pide a vuestro DPO o abogado que revise las secciones 3 y 6 antes de publicar.*
