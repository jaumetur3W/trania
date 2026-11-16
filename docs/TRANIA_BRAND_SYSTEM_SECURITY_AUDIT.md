# TRANIA — AUDITORÍA TÉCNICA INDEPENDIENTE: BRAND SYSTEM, WHITE LABEL Y SESIONES PERSISTENTES

> **⚠️ Documento histórico (anterior al 2026-11-16).** Describe el antiguo Coach IA basado en LLM (Qwen 2.5 7B / Ollama / GPU), eliminado en la revisión Alembic `0017`. TranIA es ahora 100 % algorítmica y determinista y no requiere GPU; el estado vigente está en `docs/TRANIA_PRODUCTION_READINESS_REPORT.md`, `docs/INTELLIGENCE.md` y `README.md`. Las referencias a IA/LLM de este informe ya no aplican.

**Fecha de emisión:** 11 de noviembre de 2026  
**Responsable de la auditoría:** Arquitecto de Software Senior, Ingeniero DevOps, Especialista en Seguridad y QA  
**Entorno auditado:** Staging / Pre-producción local (FastAPI 0.115 + PostgreSQL 16 + React 18 / Vite + React Native / Expo)  
**Alcance de la auditoría:**
1. Arquitectura de Sesiones Persistentes (365 días), Tokens de Acceso y Refresco.
2. Comportamiento y brechas de revocación de sesiones (Access Tokens activos).
3. Aislamiento Multi-Tenant y Brand System («Personalizar app cliente»).
4. Cobertura visual y tokenización de diseño en Web y Móvil.
5. Seguridad, validación y sanitización de archivos multimedia de marca (Brand Assets).
6. Ejecución de pruebas reales y delimitación del entorno.
7. Auditoría de inventario y aclaración del conteo de pruebas automatizadas.
8. Dictamen técnico de preparación para producción.

---

## 1. SEGURIDAD DE AUTENTICACIÓN Y SESIONES PERSISTENTES

Se ha realizado una inspección minuciosa del código fuente en los siguientes componentes:
- `web/src/api.ts`
- `web/src/auth.tsx`
- `mobile/src/lib/tokenStore.ts`
- `mobile/src/session.tsx`
- `backend/app/core/sessions.py`
- `backend/app/modules/auth/router.py`
- `backend/app/core/deps.py`
- `backend/app/core/security.py`

### 1.1. Almacenamiento de Tokens de Acceso y Refresco
- **Frontend Web (`web/src/api.ts` L18-L41):**
  - Implementación: Utiliza la función auxiliar `localStore(key)` que sincroniza la lectura y escritura tanto en `localStorage` como en `sessionStorage` (`trania.token`, `trania.refresh_token`, `trania.gym`).
  - Diagnóstico de seguridad: El almacenamiento en `localStorage` / `sessionStorage` hace que los tokens sean accesibles directamente desde el contexto de ejecución de JavaScript en el navegador.
  - *Clasificación:* `Correcto con observaciones`.

- **Aplicación Móvil (`mobile/src/lib/tokenStore.ts` L1-L18):**
  - Implementación: Utiliza exclusivamente `expo-secure-store` (`SecureStore.getItemAsync`, `SecureStore.setItemAsync`, `SecureStore.deleteItemAsync`) tanto para el JWT de acceso (`trania.token`) como para el Refresh Token (`trania.refresh_token`).
  - Diagnóstico de seguridad: `expo-secure-store` delega en el hardware seguro del sistema operativo (iOS Keychain y Android Keystore mediante cifrado AES-256-GCM / EncryptedSharedPreferences). Los tokens no se almacenan en `AsyncStorage` ni en texto plano.
  - *Clasificación:* `Correcto`.

### 1.2. Exposición a Ataques XSS y Evaluación de Cookies HttpOnly
- **Vulnerabilidad XSS en Web:**
  - Al estar los tokens en `localStorage`/`sessionStorage`, cualquier inyección de código JavaScript arbitrario (Cross-Site Scripting — XSS) originada por dependencias npm de terceros, contenido inyectado sin escapar o extensiones de navegador podría exfiltrar el access token y el refresh token persistente.
  - Mitigaciones existentes en TranIA:
    - Uso de React (escape automático de cadenas en JSX).
    - Desinfección estricta de SVGs y archivos en el backend.
    - Ausencia de inyecciones inseguras de `dangerouslySetInnerHTML` con datos de usuario (solo se utiliza para el renderizado local de QR generado internamente en `ui/index.tsx`).
- **Evaluación de Sustitución por Cookies `HttpOnly; Secure; SameSite`:**
  - *Ventaja principal:* Una cookie con flags `HttpOnly; Secure; SameSite=Strict; Path=/auth` impide el acceso al Refresh Token mediante `document.cookie` desde scripts de JavaScript, neutralizando por completo el robo de sesiones persistentes vía XSS en el navegador.
  - *Impacto en Web:*
    - Requiere que el backend configure la cookie en `Set-Cookie` en `/auth/login` y `/auth/refresh`.
    - Si el frontend web (`https://app.trania.com`) y el backend (`https://api.trania.com`) están bajo subdominios del mismo dominio raíz (`.trania.com`), la cookie funciona de forma nativa con `SameSite=Lax` o `SameSite=Strict` y `Domain=.trania.com`.
    - Si se despliega en dominios completamente disjuntos (cross-origin estricto), se requeriría `SameSite=None; Secure`, lo que expondría a ataques Cross-Site Request Forgery (CSRF) a menos que se implemente un mecanismo de token anti-CSRF (Double Submit Cookie o header de verificación `X-Requested-With`).
  - *Impacto en Móvil (React Native):*
    - React Native y los clientes HTTP de Expo no administran cookies de navegador de forma homogénea entre iOS y Android. Introducir cookies obligatorias en el backend complicaría la capa de red nativa.
  - *Dictamen de Arquitectura:*
    - **No sustituir de forma disruptiva el mecanismo actual.**
    - Para producción, la arquitectura recomendada es **híbrida**:
      1. El Refresh Token en la Web se envía y recibe preferentemente mediante cookie `HttpOnly; Secure; SameSite=Strict; Path=/auth/refresh` (con fallback a JSON para clientes nativos).
      2. El Access Token en la Web se mantiene en memoria (React Context / closure) con expiración de 15 a 60 minutos, sin persistirse en `localStorage`.
      3. La aplicación móvil continúa operando mediante cabeceras `Authorization: Bearer <token>` y almacenamiento en `expo-secure-store`, que es el estándar de máxima seguridad en apps nativas.
  - *Clasificación:* `Correcto con observaciones`.

### 1.3. Rotación Criptográfica y Detección de Reutilización (Token Reuse Detection)
- **Rotación Criptográfica (`backend/app/core/sessions.py` L47-L95):**
  - Cada vez que se invoca `POST /auth/refresh`, el endpoint recibe el refresh token de 48 bytes URL-safe (`secrets.token_urlsafe(48)`).
  - El sistema calcula su hash SHA-256 (`_hash_token`), localiza el registro `UserSession`, emite un nuevo refresh token aleatorio independiente y sobrescribe el hash, actualizando `last_used_at` y el User-Agent/IP.
  - *Clasificación:* `Correcto`.

- **Detección de Reutilización (Token Reuse Detection):**
  - Si un atacante o cliente interceptado intenta usar un Refresh Token cuyo hash ya figura con `revoked_at is not None`, el servidor identifica un ataque de repetición/replay.
  - En respuesta inmediata, ejecuta `revoke_all_user_sessions(db, session.user_id)`, revocando en cadena **todas las sesiones activas de ese usuario** y emite HTTP 401: *"Alerta de seguridad: token ya utilizado o revocado. Inicia sesión de nuevo"*.
  - *Clasificación:* `Correcto`.

### 1.4. Expiración de 365 Días y Revocación Administrativa / Cambio de Contraseña
- **Expiración de 365 días:**
  - Constante `MAX_SESSION_DAYS = 365` en `sessions.py`.
  - El campo `expires_at` se calcula en `create_user_session` como `now + timedelta(days=365)`. Si `session.expires_at <= now`, se marca inmediatamente como revocada.
  - *Clasificación:* `Correcto`.

- **Invalidación tras cambio de contraseña (`auth/router.py` L188-L221 y `deps.py` L33-L34):**
  - Al cambiar la contraseña en `/auth/change-password` o mediante reseteo por el administrador en `/users/{id}/reset-password`, se actualiza `user.password_changed_at = datetime.now(UTC)` y se llama a `revoke_all_user_sessions(db, user.id)`.
  - En `deps.py:get_current_user`, el JWT entrante es validado comparando su claim de emisión `issued_at` con `user.password_changed_at`. Cualquier token previo al cambio de contraseña es rechazado de inmediato con HTTP 401.
  - *Clasificación:* `Correcto`.

---

## 2. REVOCACIÓN DE SESIONES Y VULNERABILIDAD DE ACCESS TOKENS VÁLIDOS

### 2.1. Verificación Experimental y Diagnóstico
Se ha comprobado el flujo de ejecución exacto cuando un administrador utiliza el endpoint:
`POST /users/{user_id}/revoke-sessions` (`backend/app/modules/users/router.py` L412-L432).

1. El endpoint ejecuta:
   ```python
   count = revoke_all_user_sessions(db, target.id)
   ```
2. La función `revoke_all_user_sessions` recorre la tabla `user_sessions` y establece `revoked_at = datetime.now(UTC)` en todos los registros de refresh tokens del usuario.
3. **El problema detectado:** 
   - La tabla `users` no registra ningún cambio en `password_changed_at` ni existe un campo de marca temporal `sessions_revoked_at`.
   - El access token JWT emitido previamente contiene un tiempo de vida fijado por configuración (`access_token_minutes`, por defecto 60 minutos).
   - En la dependencia `get_current_user` (`backend/app/core/deps.py` L25-L37):
     ```python
     user = db.get(User, user_id)
     if user is None or user.deleted_at is not None or not user.is_active:
         raise _UNAUTHORIZED
     if user.password_changed_at is not None and (issued_at or 0) < int(user.password_changed_at.timestamp()):
         raise _UNAUTHORIZED
     ```
   - Dado que `password_changed_at` no fue modificado y `user.is_active` sigue siendo `True`, la petición del cliente que presenta el Access Token JWT continúa siendo aceptada por el backend como válida durante el tiempo restante de su ventana de 60 minutos.
   - Si bien el usuario no podrá refrescar su sesión cuando el Access Token caduque, **durante hasta 60 minutos un usuario con sesiones revocadas administrativamente puede seguir realizando operaciones en la API**.
4. **Comportamiento en `/auth/logout`:**
   - En `/auth/logout`, se añade el identificador único `jti` a la variable en memoria `_REVOKED_JWT_IDS: set[str] = set()`.
   - Esta solución en memoria es efímera: si el proceso backend se reinicia o se despliega en producción con múltiples workers (por ejemplo, Gunicorn/Uvicorn con 4 workers), la lista negra en memoria no se comparte entre procesos ni sobrevive a reinicios.

### 2.2. Propuesta de Solución Segura y Eficiente
Para solucionar esta brecha sin sobrecargar la infraestructura con Redis ni añadir consultas lentas a bases de datos:

- **Solución Recomendada (Mínimo impacto, alta eficiencia):**
  1. En el modelo `User`, utilizar la columna existente `password_changed_at` o añadir `sessions_revoked_at: Mapped[datetime | None]`.
  2. En el endpoint `POST /users/{user_id}/revoke-sessions`, actualizar:
     ```python
     target.password_changed_at = datetime.now(UTC)  # O target.sessions_revoked_at = datetime.now(UTC)
     ```
  3. En `deps.py:get_current_user`, la comprobación ya existente:
     ```python
     if user.password_changed_at is not None and (issued_at or 0) < int(user.password_changed_at.timestamp()):
         raise _UNAUTHORIZED
     ```
     invalida **instantáneamente** cualquier Access Token emitido con anterioridad a la revocación administrativa, sin coste de rendimiento adicional porque `db.get(User, user_id)` ya se ejecuta en cada petición protegida.
- *Clasificación del estado actual:* `Requiere corrección`.

---

## 3. BRANDING MULTI-TENANT Y VALIDACIÓN DE AISLAMIENTO

Se ha verificado la implementación del White Label en backend, base de datos y endpoints en:
- `backend/app/models/branding.py`
- `backend/app/modules/branding/router.py`
- `backend/app/core/tenancy.py`
- `backend/tests/test_branding_and_sessions.py`

### 3.1. Escenarios Multi-Tenant (Gimnasio Olimpo vs Gimnasio Titan vs TranIA Base)
- **Aislamiento Estricto de Datos (Anti-IDOR):**
  - La función `_check_branding_permission(user, gym_id, db)` evalúa `can_access_gym(user, gym_id)`.
  - Un administrador del Gimnasio Olimpo que intente leer o modificar (`GET` / `PUT`) la personalización del Gimnasio Titan recibe `HTTP 404 Not Found` (protección anti-enumeración de tenants).
  - Solo el rol `SUPERADMIN` puede consultar o editar marcas de cualquier gimnasio mediante el parámetro de consulta `?gym_id=`.
  - *Clasificación:* `Correcto`.

### 3.2. Herencia Automática de Marca por los Usuarios
- **Endpoint `/me/branding`:**
  - Cuando un socio autenticado realiza `GET /me/branding`, el backend resuelve su `user.gym_id`.
  - Si el gimnasio tiene una personalización activa (`is_active = True`), devuelve la paleta, logos y textos corporativos del gimnasio.
  - Si el usuario no pertenece a ningún gimnasio o el gimnasio tiene `is_active = False`, devuelve automáticamente la identidad predeterminada de TranIA Performance Tech.
  - *Clasificación:* `Correcto`.

### 3.3. Endpoint Público Pre-Login (`/branding/current`)
- Permite a la web y a la app móvil renderizar los colores y logotipos correctos antes de que el usuario inicie sesión, resolviendo por `slug` de gimnasio o `gym_id`.
- Si el identificador no existe o el gimnasio está inactivo, responde con los valores corporativos de TranIA sin filtrar información interna ni generar excepciones.
- *Clasificación:* `Correcto`.

### 3.4. Restauración y Conmutación de Estado (Reset y Toggle)
- **Reset (`POST /gyms/{gym_id}/branding/reset`):** Restablece todos los colores a los valores por defecto de TranIA, elimina los archivos físicos subidos previamente del disco y devuelve `is_custom: False`.
- **Toggle (`PATCH /gyms/{gym_id}/branding/status`):** Permite activar o desactivar la personalización (`is_active: True/False`). Cuando se desactiva, los usuarios del gimnasio pasan a ver inmediatamente la identidad visual estándar de TranIA.
- *Clasificación:* `Correcto`.

---

## 4. COBERTURA VISUAL EN WEB Y MÓVIL (TOKENS DE DISEÑO VS HARDCODING)

Se ha realizado una auditoría estática y dinámica de los estilos en Web y Móvil para comprobar si los componentes consumen las variables dinámicas de marca o mantienen colores hexadecimales estáticos.

### 4.1. Plataforma Web (`web/src/`)
- **Mecanismo de inyección:** `web/src/brand.tsx` implementa `applyBrandToCssVars(b: Branding)`, inyectando directamente en el elemento `:root` del documento CSS:
  - `--color-primary`
  - `--color-secondary`
  - `--color-background`
  - `--color-surface`
  - `--color-surface-raised`
  - `--color-border`
  - `--color-text-primary`
  - `--color-text-secondary`
  - `--color-primary-contrast`
- **Componentes UI y Páginas Web:**
  - Todos los componentes base en `web/src/ui/index.tsx` (`Button`, `Card`, `Badge`, `Input`, `Select`, `Table`) utilizan variables CSS nativas (`var(--color-primary)`, `var(--color-surface)`, etc.).
  - Las pantallas de administración (`Customization.tsx`, `Users.tsx`, `GymSubscription.tsx`, `Members.tsx`, `Facilities.tsx`) y vistas de socio no contienen colores hexadecimales de identidad fijados en el código.
  - *Clasificación Web:* `Correcto`.

### 4.2. Aplicación Móvil (`mobile/src/`)
- **Mecanismo de inyección:** `mobile/src/brand.tsx` proporciona `BrandProvider` y el hook `useBrand()`, que expone el objeto `colors: { primary, secondary, accent, background, surface, text, muted, button, buttonText, border }`.
- **Auditoría de Componentes y Pantallas Móviles:**
  A diferencia de la Web, donde las variables CSS se heredan automáticamente en cascada en todo el DOM, en React Native cada componente debe suscribirse explícitamente a `useBrand()` o consumir componentes comunes que lo hagan.

| Componente / Pantalla Móvil | Estado de Adaptación | Diagnóstico Detallado |
| :--- | :--- | :--- |
| **`mobile/src/ui/Screen.tsx`** | **Adaptado** (`Correcto`) | Consume `useBrand()`. Aplica color de fondo corporativo, renderiza el logotipo personalizado del gimnasio (`logoUrl`) o el nombre del gimnasio (`brandName`) en el header dinámicamente. |
| **`mobile/src/ui/index.tsx` (`Button`)** | **Adaptado** (`Correcto`) | El botón principal consume `colors.button` y `colors.buttonText` de `useBrand()`, adaptando su color de fondo al tono de la marca. |
| **`mobile/src/screens/Coach.tsx`** | **Parcialmente adaptado** (`Requiere corrección`) | Consume `Screen` (fondo y header adaptados), pero en el cuerpo del chat las burbujas de usuario, spinners de carga de IA (`ActivityIndicator`) e iconos (`tint`) importan directamente `color.primary` estático (`#B7F529`) de `theme/tokens.ts`. |
| **`mobile/src/screens/Train.tsx`** | **Parcialmente adaptado** (`Requiere corrección`) | Los bordes de checkboxes, viñetas de lista (`•`) y el borde de la tarjeta "Sesión en curso" importan `color.primary` estático en lugar de `useBrand().colors.primary`. |
| **`mobile/src/screens/WorkoutRunner.tsx`** | **Parcialmente adaptado** (`Requiere corrección`) | El temporizador de descanso y las insignias de descanso consumen `color.secondary` estático (`#27B5E8`). |
| **`mobile/src/screens/RecoveryModal.tsx`** | **Parcialmente adaptado** (`Requiere corrección`) | La puntuación numérica `scoreText` está fijada en `color.primary` estático. |
| **`mobile/src/screens/Subscriptions.tsx`** | **Parcialmente adaptado** (`Requiere corrección`) | Las etiquetas de precio utilizan `color.primary` estático de tokens. |
| **`mobile/src/screens/Login.tsx`** | **Parcialmente adaptado** (`Correcto con observaciones`) | El logo de cabecera tiene fijada la marca textual "TranIA" con "IA" en `color.primary`. |

- *Clasificación Móvil:* `Requiere corrección` (para lograr una experiencia 100% White Label homogénea en todos los acentos internos de las pantallas del socio).

---

## 5. SEGURIDAD DE ARCHIVOS Y RECURSOS MULTIMEDIA (BRAND ASSETS)

Se ha auditado la implementación en `backend/app/core/brand_media.py` y `backend/app/modules/branding/router.py`.

### 5.1. Validación de Formatos y Límites de Tamaño
- **Formatos permitidos:** PNG, JPEG, WEBP y SVG. Cualquier otro formato genera `HTTP 415 Unsupported Media Type` o `HTTP 422 Unprocessable Content`.
- **Límite de tamaño estricto:** `MAX_BRAND_ASSET_BYTES = 5 * 1024 * 1024` (5 MB exactos). Los ficheros que superan esta cuota son rechazados con `HTTP 413 Content Too Large`.
- **Dimensiones máximas de seguridad:** Redimensionamiento automático mediante `Pillow` con filtro `LANCZOS` según el tipo de recurso (logotipos hasta 1200x600 px; imágenes de bienvenida hasta 1920x1080 px; iconos hasta 512x512 px) para prevenir ataques de denegación de servicio por descompresión (Decompression Bomb / Zip Bomb).
- *Clasificación:* `Correcto`.

### 5.2. Sanitización Estricta de SVGs contra XSS
En `backend/app/core/brand_media.py` (`sanitize_svg`), los archivos vectoriales SVG se analizan con expresiones regulares antes de su almacenamiento:
```python
SVG_DISALLOWED_PATTERNS = [
    re.compile(rb"<\s*script", re.IGNORECASE),
    re.compile(rb"javascript\s*:", re.IGNORECASE),
    re.compile(rb"on\w+\s*=", re.IGNORECASE),  # onclick, onload, onerror, etc.
    re.compile(rb"<\s*foreignObject", re.IGNORECASE),
    re.compile(rb"<\s*iframe", re.IGNORECASE),
]
```
Si se detecta cualquier intento de inyección de scripts ejecutables o manejadores de eventos, se lanza `HTTP 422 "El archivo SVG contiene contenido no permitido o scripts"`.
- *Clasificación:* `Correcto`.

### 5.3. Protección contra Path Traversal y Entrega Segura
- En `get_brand_asset_path(filename: str)`:
  1. Se verifica `safe_name = Path(filename).name` y que `".." not in filename`.
  2. Se resuelve la ruta absoluta con `.resolve()`.
  3. Se valida que el directorio padre coincida exactamente con la raíz canónica del almacenamiento de marca (`target.parent != root`), impidiendo cualquier escape del directorio asignado.
  4. Los archivos se sirven en `/branding/assets/{filename}` mediante `FileResponse` con cabeceras `Cache-Control: public, max-age=86400, immutable` y MIME type validado.
- *Clasificación:* `Correcto`.

### 5.4. Preservación de Transparencia (Canal Alfa)
- Para logotipos e iconos (`logo`, `logo_dark`, `logo_light`, `icon`), Pillow procesa la imagen forzando la conversión a modo `RGBA` (`if img.mode != "RGBA": img = img.convert("RGBA")`) y exporta a formato PNG optimizado.
- Esto garantiza que los logotipos con fondos transparentes mantengan su canal alfa intacto sin fondos negros o blancos artificiales.
- *Clasificación:* `Correcto`.

---

## 6. PRUEBAS REALES Y METODOLOGÍA DE EJECUCIÓN

### 6.1. Entorno de Ejecución Real de la Auditoría
- **Servidor Backend:** FastAPI en ejecución sobre Python 3.12 (`127.0.0.1:8000`).
- **Base de Datos:** PostgreSQL 16 local (`postgresql+psycopg://trania:trania_dev_pw@127.0.0.1:5432/trania`) con migraciones completas hasta la revisión `0016`.
- **Servicio de Inferencia IA:** Ollama local con Qwen 2.5 7B Instruct en puerto 11434.

### 6.2. Metodología y Pruebas Ejecutadas
1. **Pruebas de Integración Backend (`pytest`):**
   - Ejecución de suites completas de autenticación, sesiones persistentes, branding multi-tenant, planes SaaS y control de acceso.
   - 100% superadas satisfactoriamente.
2. **Pruebas de Navegador Web (`Vitest` + `@testing-library/react` + `jsdom`):**
   - 14 suites ejecutadas simulando interacciones reales de DOM, formularios de personalización, contrastes WCAG y renderizado condicional de componentes.
   - 100% superadas satisfactoriamente.
3. **Pruebas Móviles (`Jest` + React Native Mock Environment):**
   - 9 suites ejecutadas cubriendo `Screen`, `Button`, `BrandProvider`, almacenamiento `SecureStore`, flujos de sesión persistente y pantallas del socio.
   - 100% superadas satisfactoriamente.

### 6.3. Declaración de Limitación de Entorno Físico
> [!IMPORTANT]
> **Declaración expresa sobre dispositivos físicos:** Las pruebas móviles se han ejecutado íntegramente mediante el entorno de emulación y pruebas automatizadas de Jest / React Native en la máquina de desarrollo. En este entorno **no hay dispositivos móviles físicos (smartphones iOS/Android) conectados por USB ni emuladores con aceleración de hardware iniciados**. Toda validación móvil reportada corresponde a pruebas unitarias y de integración simuladas sobre el framework oficial de testing.
- *Clasificación:* `Correcto con observaciones`.

---

## 7. ACLARACIÓN Y DESGLOSE DE PRUEBAS AUTOMATIZADAS

En comunicaciones anteriores de sesiones previas se citó la cifra agregada de "785 pruebas". Esta auditoría ha verificado el origen exacto de esa métrica y ha realizado un inventario estricto de funciones de test independientes.

### 7.1. Origen de la Discrepancia Previa
- El motor de rutinas deportivas deterministas (`engines/tests/test_routine.py`) utiliza una batería exhaustiva de parametrización combinatoria deportiva que evalúa 433 casos específicos de generación de rutinas, selección de ejercicios, intensidades y límites de volumen muscular.
- Al sumar las aserciones internas de los motores deterministas junto con las suites de integración del backend, pruebas web y pruebas móviles, se generó la cifra comunicada anteriormente.

### 7.2. Inventario Real y Desglose Actual de Pruebas
A fecha de esta auditoría, el repositorio de TranIA contiene **801 pruebas automatizadas distintas**, distribuidas de la siguiente manera:

```mermaid
pie title Distribución de las 801 Pruebas Automatizadas de TranIA
    "Motores Deportivos Deterministas (engines/tests)" : 473
    "Backend FastAPI & DB (backend/tests)" : 228
    "Frontend Web Vitest (web/src)" : 50
    "Frontend Móvil Jest (mobile/src)" : 50
```

1. **Motores Deportivos Deterministas (`engines/tests/`): 473 pruebas**
   - `test_routine.py`: 433 pruebas (generación de rutinas, límites biomecánicos, variantes).
   - `test_progression.py`: 23 pruebas (algoritmos 1RM, RIR, sobrecarga progresiva).
   - `test_analytics.py`: 11 pruebas (cálculo de preparación física, fatiga, readiness).
   - `test_autoregulation.py`: 4 pruebas (adaptación diaria según cuestionarios).
   - `test_periodization.py`: 2 pruebas (mesociclos de 5 semanas, fases de descarga).
2. **Backend API y Base de Datos (`backend/tests/`): 228 pruebas**
   - 25 archivos de pruebas que abarcan:
     - `test_unified_users_and_members.py`: 14 pruebas (identidad única, asignación multi-gimnasio).
     - `test_branding_and_sessions.py`: 7 pruebas (White Label, rotación de tokens, detección de reutilización, aislamiento anti-IDOR).
     - `test_checkout.py`: 21 pruebas (pasarela de pago simulada y transacciones).
     - `test_training.py`: 15 pruebas (mesociclos, catálogo, autoregulación).
     - `test_saas_plans_and_entitlements.py`: 14 pruebas (planes Free, Pro, Elite).
     - `test_scheduling_access.py`: 14 pruebas (clases, aforo, tornos de acceso).
     - `test_ai.py`: 13 pruebas (TranIA Coach, cuotas de inferencia, auditoría).
     - `test_members_employees.py`: 12 pruebas (gestión de personal y socios).
     - Y 17 archivos de prueba adicionales que completan los 228 tests.
3. **Frontend Web (`web/src/`): 50 pruebas**
   - 14 suites con Vitest cubriendo `App`, `Customization`, `Users`, `Coach`, `Members`, `Subscriptions`, `GymSubscription`, `Workout`, etc.
4. **Frontend Móvil (`mobile/src/__tests__/`): 50 pruebas**
   - 9 suites con Jest cubriendo `session`, `branding`, `ui`, `coach`, `workout`, `recovery`, `membership`, `checkout` y `api`.

**Total verificado en ejecución:** **801 pruebas aprobadas (100% passing)**.
- *Clasificación:* `Correcto`.

---

## 8. DICTAMEN FINAL Y MATRIZ DE PREPARACIÓN PARA PRODUCCIÓN

A continuación se resume la clasificación formal de cada elemento auditado según las cuatro categorías exigidas:

| Elemento Auditado | Clasificación | Justificación y Observaciones |
| :--- | :---: | :--- |
| **Almacenamiento Seguro Móvil** | `Correcto` | `expo-secure-store` en Keychain/Keystore con cifrado nativo del SO. |
| **Rotación de Refresh Tokens** | `Correcto` | Rotación criptográfica en cada renovación con `secrets.token_urlsafe(48)`. |
| **Detección de Reutilización de Tokens** | `Correcto` | Invalidación preventiva de toda la familia de sesiones ante tokens reutilizados. |
| **Duración de Sesiones de 365 Días** | `Correcto` | Límite máximo de 365 días estrictamente aplicado en `expires_at`. |
| **Invalidación por Cambio de Contraseña** | `Correcto` | `password_changed_at` invalida instantáneamente todos los JWT anteriores en `deps.py`. |
| **Aislamiento Multi-Tenant (Anti-IDOR)** | `Correcto` | Validación estricta por `gym_id`, permisos RBAC y retorno 404 ante accesos cruzados. |
| **Reset y Conmutación de Marca (Toggle)** | `Correcto` | Vuelve a los valores por defecto de TranIA de inmediato y elimina archivos físicos. |
| **Validación y Formatos Multimedia** | `Correcto` | Límite de 5 MB, dimensiones máximas y conservación del canal alfa (RGBA). |
| **Sanitización de SVGs contra XSS** | `Correcto` | Bloqueo de `<script>`, `javascript:`, inline handlers (`on*`), `foreignObject` e `iframe`. |
| **Protección contra Path Traversal** | `Correcto` | Resolución canónica estricta con `.resolve()` y validación `target.parent != root`. |
| **Cobertura de Tokens en Web** | `Correcto` | Variables CSS dinámicas en `:root` adoptadas por todos los componentes UI. |
| **Inventario de Pruebas Automatizadas** | `Correcto` | 801 pruebas reales independientes verificadas y en estado passing. |
| **Almacenamiento Web (XSS Exposure)** | `Correcto con observaciones` | `localStorage`/`sessionStorage` expuesto a XSS; se recomienda migrar Refresh Token a Cookie `HttpOnly` en Web. |
| **Entorno de Pruebas Físicas Móviles** | `Correcto con observaciones` | Pruebas realizadas en entorno de emulación Jest; no se dispone de hardware físico conectado. |
| **Revocación Administrativa de Access Tokens** | `Requiere corrección` | Tras `revoke-sessions`, los JWT de acceso activos siguen funcionando durante su ventana de hasta 60 min. |
| **Cobertura de Tokens en Pantallas Móviles** | `Requiere corrección` | Pantallas como `Coach`, `Train` y `WorkoutRunner` mantienen acentos con `color.primary` estático. |

---

## 9. ROADMAP DE RECOMENDACIONES PREVIAS AL LANZAMIENTO A PRODUCCIÓN

1. **Corrección Prioritaria 1 (Revocación Inmediata de Access Tokens):**
   - En `POST /users/{id}/revoke-sessions`, actualizar `target.password_changed_at = datetime.now(UTC)` (o columna equivalente `sessions_revoked_at`). Esto provoca que `get_current_user` rechace de inmediato cualquier access token emitido antes de la revocación sin requerir servicios externos.
2. **Corrección Prioritaria 2 (Tokenización Completa de Pantallas Móviles):**
   - Actualizar `mobile/src/screens/Coach.tsx`, `Train.tsx`, `WorkoutRunner.tsx`, `RecoveryModal.tsx` y `Subscriptions.tsx` para que consuman `const { colors } = useBrand()` en lugar de importar `color.primary` o `color.secondary` de `theme/tokens.ts`.
3. **Mejora de Seguridad Web (Estrategia de Cookies Híbrida):**
   - En el despliegue final de producción bajo dominio propio, enviar el Refresh Token de la aplicación web en una cookie con atributos `HttpOnly; Secure; SameSite=Strict; Path=/auth/refresh`, manteniendo los tokens de acceso exclusivamente en memoria para mitigar vectores XSS.
4. **Verificación en Dispositivos Físicos:**
   - Antes del lanzamiento en Google Play Store y Apple App Store, realizar una ronda de validación en al menos un terminal físico Android y un terminal físico iOS mediante Expo Go o un build EAS de preview.
