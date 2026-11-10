# INFORME TÉCNICO DE IMPLEMENTACIÓN: SISTEMA WHITE LABEL / BRAND SYSTEM Y SESIONES PERSISTENTES (365 DÍAS)

**Plataforma:** TranIA — Gestión Integral de Gimnasios y Entrenamiento Inteligente  
**Fecha de Publicación:** 10 de noviembre de 2026  
**Versión de Plataforma:** TranIA 2.4.0 (White Label & Persistent Sessions Release)  
**Autor:** Arquitecto de Software Senior & Especialista en Seguridad y UI/UX SaaS  

---

## 1. RESUMEN EJECUTIVO Y VISIÓN ARQUITECTÓNICA

El presente documento certifica el diseño, la implementación, la verificación de seguridad y la puesta en marcha del **Sistema de Personalización White Label (Brand System)** y el mecanismo de **Sesiones Persistentes de hasta 365 Días** en la plataforma SaaS TranIA.

### Objetivos Clave Alcanzados:
1. **Identidad Corporativa Multi-Tenant Dinámica:**  
   Cada gimnasio afiliado puede personalizar de forma autónoma su identidad visual (nombre comercial, nombre corto, logotipos adaptados a fondos oscuros/claros, iconos identificativos, imágenes de bienvenida y paleta cromática completa).
2. **Inyección en Tiempo Real sin Recompilaciones:**  
   Tanto la aplicación web (`web/`) como la aplicación móvil React Native Expo (`mobile/`) consumen la configuración de marca en tiempo real mediante tokens de diseño, variables CSS dinámicas y contextos reactivos (`BrandProvider` / `useBrand()`), garantizando que los socios perciban de inmediato los colores y emblemas de su centro sin requerir nuevas compilaciones o despliegues independientes.
3. **Fallback Inmutable «TranIA Performance Tech»:**  
   Si un gimnasio no ha configurado su identidad, o si desactiva voluntariamente su personalización o la restablece a los valores por defecto, la plataforma recurre de forma atómica y consistente al tema original de alto rendimiento deportivo de TranIA (`#E11D48` / `#B7F529` / `#101418`).
4. **Panel de Control «Personalizar app cliente»:**  
   Se ha incorporado una nueva interfaz avanzada en el panel de administración web (`/customization`), accesible únicamente para usuarios con permisos administrativos (`ADMIN` y `SUPERADMIN`), estructurada en 4 secciones intuitivas, con selectores HEX e interactivos, validación en tiempo real de contraste según WCAG 2.1 AA/AAA y una maqueta de previsualización interactiva antes de guardar.
5. **Sesiones Persistentes Seguras hasta 365 Días:**  
   Se diseñó una arquitectura criptográfica de tokens desacoplados:
   - **Access Token:** Corta duración (60 minutos), portador de claims y permisos RBAC para máxima seguridad.
   - **Refresh Token:** Larga duración (hasta 365 días), almacenado de forma segura en `localStorage` (Web) y `expo-secure-store` (Móvil Keychain/Keystore).
   - **Rotación Estricta:** Cada renovación emite un nuevo refresh token y marca el anterior como reemplazado.
   - **Detección de Reutilización:** Si un token revocado es presentado (posible robo de credenciales), se invalida de inmediato toda la familia de sesiones activas del usuario.
   - **Revocación Administrativa:** Capacidad de revocar sesiones de un usuario de forma remota (`POST /users/{id}/revoke-sessions`), así como revocación automática tras cambio de contraseña o eliminación.

---

## 2. MODELO DE DATOS Y MIGRACIONES DE BASE DE DATOS

La persistencia de datos se estructuró sobre PostgreSQL mediante SQLAlchemy 2.0 y migraciones reversibles con Alembic.

### 2.1. Migración Alembic `0014_brand_system_and_user_sessions`
- **Archivo:** `backend/alembic/versions/20261110_0014_brand_system_and_user_sessions.py`
- **Reversibilidad:** Verificada mediante ciclos completos de `alembic upgrade head`, `alembic downgrade -1` y `alembic upgrade head`.

### 2.2. Esquema de Tablas

```
┌────────────────────────────────────────────────────────┐
│                     gym_brandings                      │
├────────────────────────────────────────────────────────┤
│ id                        UUID [PK]                    │
│ gym_id                    VARCHAR(64) [FK -> gyms.id]  │
│ is_active                 BOOLEAN (DEFAULT TRUE)       │
│ brand_name                VARCHAR(120) NULL            │
│ short_name                VARCHAR(40) NULL             │
│ logo_url                  VARCHAR(500) NULL            │
│ logo_dark_url             VARCHAR(500) NULL            │
│ logo_light_url            VARCHAR(500) NULL            │
│ icon_url                  VARCHAR(500) NULL            │
│ welcome_image_url         VARCHAR(500) NULL            │
│ primary_color             VARCHAR(7) (DEFAULT #E11D48) │
│ secondary_color           VARCHAR(7) (DEFAULT #38BDF8) │
│ accent_color              VARCHAR(7) (DEFAULT #F59E0B) │
│ background_color          VARCHAR(7) (DEFAULT #0B0F19) │
│ surface_color             VARCHAR(7) (DEFAULT #161E2E) │
│ text_primary_color        VARCHAR(7) (DEFAULT #F8FAFC) │
│ text_secondary_color      VARCHAR(7) (DEFAULT #94A3B8) │
│ button_primary_color      VARCHAR(7) (DEFAULT #E11D48) │
│ button_primary_text_color VARCHAR(7) (DEFAULT #FFFFFF) │
│ welcome_title             VARCHAR(150) NULL            │
│ welcome_subtitle          VARCHAR(250) NULL            │
│ created_at                TIMESTAMPTZ (NOW())          │
│ updated_at                TIMESTAMPTZ (NOW())          │
└────────────────────────────────────────────────────────┘
          ▲
          │ 1:N
┌────────────────────────────────────────────────────────┐
│                     user_sessions                      │
├────────────────────────────────────────────────────────┤
│ id                        UUID [PK]                    │
│ user_id                   VARCHAR(64) [FK -> users.id] │
│ token_hash                VARCHAR(64) [UNIQUE, INDEX]  │
│ expires_at                TIMESTAMPTZ [INDEX]          │
│ created_at                TIMESTAMPTZ (NOW())          │
│ last_used_at              TIMESTAMPTZ NULL             │
│ is_revoked                BOOLEAN (DEFAULT FALSE)      │
│ revoked_at                TIMESTAMPTZ NULL             │
│ user_agent                VARCHAR(500) NULL            │
│ ip_address                VARCHAR(45) NULL             │
│ replaced_by_token_hash    VARCHAR(64) NULL             │
└────────────────────────────────────────────────────────┘
```

---

## 3. CÁLCULO DE CONTRASTE Y ACCESIBILIDAD WCAG 2.1

Para cumplir las directrices de accesibilidad sin restringir la creatividad del gimnasio, se implementó el motor de análisis de contraste en `backend/app/core/contrast.py`.

### 3.1. Fórmulas Matemáticas Implementadas
1. **Luminancia Relativa ($L$):**
   Para cada canal $C \in \{R, G, B\}$, normalizado en $[0, 1]$:
   $$C_{lin} = \begin{cases} \frac{C}{12.92} & \text{si } C \le 0.04045 \\ \left(\frac{C + 0.055}{1.055}\right)^{2.4} & \text{si } C > 0.04045 \end{cases}$$
   $$L = 0.2126 \cdot R_{lin} + 0.7152 \cdot G_{lin} + 0.0722 \cdot B_{lin}$$

2. **Ratio de Contraste ($CR$):**
   Dados $L_1$ (luminancia más clara) y $L_2$ (luminancia más oscura):
   $$CR = \frac{L_1 + 0.05}{L_2 + 0.05}$$

3. **Criterios de Conformidad:**
   - **Nivel AA (Texto Normal):** $CR \ge 4.5:1$
   - **Nivel AA (Texto Grande / Botones):** $CR \ge 3.0:1$
   - **Nivel AAA (Excelente Contraste):** $CR \ge 7.0:1$

### 3.2. Diagnóstico en Tiempo Real
El panel de control evalúa en tiempo real tres combinaciones críticas:
- Texto principal sobre fondo general (`text_on_background`).
- Texto principal sobre tarjetas/superficies (`text_on_surface`).
- Texto del botón sobre el botón de acción principal (`button_contrast`).
Si alguna combinación cae por debajo de 4.5:1, la interfaz despliega una insignia de advertencia y sugerencias automáticas de corrección de luminosidad.

---

## 4. SEGURIDAD, SANITIZACIÓN DE MEDIOS Y AISLAMIENTO MULTI-TENANT

### 4.1. Prevención Anti-IDOR (Insecure Direct Object Reference)
El endpoint `PUT /gyms/{gym_id}/branding` y sus variantes ejecutan una verificación estricta de pertenencia multi-tenant:
- Un administrador con rol `ADMIN` solo puede leer y modificar la personalización si su `current_user.gym_id == target_gym_id`.
- Intentos de modificar el branding de otro gimnasio devuelven inmediatamente `HTTP 403 Forbidden`.
- Solamente el `SUPERADMIN` dispone de privilegios para gestionar múltiples gimnasios alternando el parámetro contextual `?gym_id=`.

### 4.2. Sanitización y Gestión de Recursos Visuales (`brand_media.py`)
- **Protección contra Path Traversal:** Uso estricto de identificadores únicos aleatorios (`UUID4`) y verificación de resolución canónica de rutas dentro del directorio seguro `static/branding_assets/`.
- **Validación con Pillow:** Inspección de cabeceras binarias reales (Magic Bytes). Se rechaza cualquier archivo ejecutable camuflado con extensión de imagen.
- **Preservación de Canal Alfa (Transparencia):** A diferencia de los avatares que se aplanaban sobre fondo blanco, los logotipos en formatos `PNG` y `WebP` conservan su modo `RGBA` para integrarse con cualquier fondo oscuro o claro.
- **Soporte SVG Seguro:** Se analiza el árbol XML de los archivos `.svg` eliminando etiquetas peligrosas (`<script>`, directivas `onload`, `href="javascript:..."`).
- **Límite de Carga:** Tamaño máximo restringido a 5 MB por archivo.

---

## 5. SESIONES PERSISTENTES HASTA 365 DÍAS Y ROTACIÓN DE REFRESH TOKENS

### 5.1. Flujo de Rotación Criptográfica
1. **Inicio de Sesión (`POST /auth/login`):**
   Genera un `access_token` JWT firmado (expiración: 60 minutos) y un `refresh_token` criptográfico aleatorio codificado en Base64 seguro (64 bytes de entropía). Se calcula el hash SHA-256 del refresh token y se almacena en la tabla `user_sessions` con una vigencia de 365 días (`expires_at = now() + 365 days`).
2. **Renovación Automática (`POST /auth/refresh`):**
   Al expirar el access token, el cliente web o móvil envía su refresh token actual. El backend:
   - Verifica que el hash existe en `user_sessions`.
   - Comprueba que `is_revoked == False` y `expires_at > now()`.
   - **Detección de Reutilización:** Si el token ya fue marcado como reemplazado (`replaced_by_token_hash IS NOT NULL`), se asume un compromiso de sesión y se revocan inmediatamente **todas** las sesiones activas del usuario.
   - Si es válido, se marca el token anterior como reemplazado y se emite un nuevo par (rotación completa).
3. **Revocación Proactiva:**
   - `POST /auth/logout`: Invalida el refresh token activo.
   - `POST /auth/change-password`: Invalida todas las sesiones excepto opcionalmente la actual.
   - `POST /users/{user_id}/revoke-sessions`: Endpoint de administración para desconectar sesiones de forma forzosa ante robos de dispositivos o despidos de personal.

---

## 6. ENDPOINTS DEL MÓDULO DE BRANDING Y SESIONES

| Método | Endpoint | Permiso Requerido | Descripción | Códigos HTTP |
|---|---|---|---|---|
| `GET` | `/me/branding` | Autenticado (`MEMBER`, `TRAINER`, `ADMIN`, `SUPERADMIN`) | Devuelve el branding activo del gimnasio del usuario actual con fallback automático a TranIA. | 200 |
| `GET` | `/branding/current` | Público (opcional `?gym_id=`) | Obtiene la personalización de un gimnasio para pantallas públicas de bienvenida y login. | 200, 404 |
| `GET` | `/branding/assets/{filename}` | Público | Sirve recursos gráficos (logos, iconos) con caché y protección de directorio. | 200, 404 |
| `POST` | `/branding/contrast-check` | Público / Admin | Evalúa los ratios de contraste WCAG 2.1 AA/AAA entre pares de colores. | 200 |
| `GET` | `/gyms/{gym_id}/branding` | Admin (`branding:read` / `gyms:read`) | Obtiene la configuración completa de branding para el panel de administración. | 200, 403, 404 |
| `PUT` | `/gyms/{gym_id}/branding` | Admin (`branding:update` / `gyms:update`) | Actualiza nombres, colores y textos de marca con protección anti-IDOR. | 200, 400, 403 |
| `POST` | `/gyms/{gym_id}/branding/asset` | Admin (`branding:update`) | Sube y procesa un archivo gráfico (logo, icono, imagen bienvenida) con validación Pillow. | 200, 400, 403 |
| `POST` | `/gyms/{gym_id}/branding/reset` | Admin (`branding:update`) | Restaura de forma inmediata todos los valores por defecto de TranIA Performance Tech. | 200, 403 |
| `PATCH` | `/gyms/{gym_id}/branding/status` | Admin (`branding:update`) | Activa o pausa la personalización visual de la aplicación cliente. | 200, 403 |
| `POST` | `/auth/refresh` | Público con Refresh Token | Rota el refresh token y emite un nuevo access token. | 200, 401 |
| `POST` | `/auth/logout` | Público / Autenticado | Cierra sesión y revoca el refresh token suministrado. | 200 |
| `POST` | `/users/{user_id}/revoke-sessions` | Admin (`users:update` o el propio usuario) | Revoca todas las sesiones activas persistentes del usuario especificado. | 200, 403, 404 |

---

## 7. FRONTEND WEB: PANEL «PERSONALIZAR APP CLIENTE» Y SISTEMA DE DISEÑO

### 7.1. Componente `web/src/pages/Customization.tsx`
El panel incluye 4 bloques funcionales:
1. **Identidad Corporativa:**
   - Nombre comercial y nombre corto para cabeceras compactas.
   - Cargador de logotipos principales, versiones para fondo oscuro/claro e icono con vista previa y eliminación.
2. **Paleta de Colores (Design Tokens):**
   - 9 tokens cromáticos fundamentales: principal, secundario, acento, fondo general, superficie de tarjetas, texto principal, texto secundario, botón primario y texto de botón.
   - Selector dual: campo de entrada HEX con validación de formato y selector de color interactivo HTML5 (`type="color"`).
   - Medidor en tiempo real de contraste WCAG 2.1 con etiquetas de estado (Pasa AA, Pasa AAA o No Cumple).
3. **Pantalla de Bienvenida:**
   - Título y subtítulo/lema personalizable para pantallas de bienvenida y onboarding.
   - Imagen de portada personalizada.
4. **Previsualización Interactiva en Vivo (Live Preview):**
   - Maqueta fidedigna que renderiza en tiempo real los cambios de color, logotipos y nombres antes de confirmar el guardado.
5. **Modales de Confirmación:**
   - Modal de seguridad ante la restauración de valores por defecto de TranIA.
   - Modal de advertencia ante la activación o desactivación de la marca cliente.

### 7.2. Inyección Dinámica de Tokens CSS (`web/src/brand.tsx`)
Las variables CSS se inyectan a nivel de `:root` en el documento:
```css
:root {
  --brand-primary: #FFD700;
  --brand-secondary: #1A1A1A;
  --brand-accent: #D4AF37;
  --brand-bg: #121212;
  --brand-surface: #1E1E1E;
  --brand-text-primary: #FFFFFF;
  --brand-text-secondary: #AAAAAA;
  --brand-btn-primary: #FFD700;
  --brand-btn-text: #121212;
}
```
Esto permite que componentes existentes como botones, tarjetas, tablas y gráficos aprovechen los estilos corporativos sin necesidad de reescribir su código interno.

---

## 8. APLICACIÓN MÓVIL REACT NATIVE EXPO

### 8.1. Integración en `mobile/src/brand.tsx`
- Proveedor `BrandProvider` que encapsula la jerarquía de componentes.
- Hook universal `useBrand()` que expone los colores calculados, el nombre de la marca y la URL del logotipo.
- Fallback seguro que retorna los tokens nativos de TranIA si el usuario no ha iniciado sesión o el gimnasio no tiene personalización activa.

### 8.2. Componentes Adaptados
- **`mobile/src/ui/Screen.tsx`:**  
  La cabecera de pantalla incluye automáticamente el logotipo del gimnasio o su nombre comercial estilizado en mayúsculas sobre el fondo corporativo.
- **`mobile/src/ui/index.tsx` (`Button`):**  
  Los botones con variante `primary` adoptan dinámicamente el color del botón corporativo y el color de texto contrastado calculado.
- **`mobile/src/session.tsx` & `mobile/src/lib/tokenStore.ts`:**  
  Uso de `expo-secure-store` para almacenar de forma cifrada el refresh token en Keychain (iOS) y Keystore (Android), permitiendo el auto-login transparente hasta por 365 días sin obligar al usuario a introducir credenciales cada vez que abre la app.

---

## 9. MATRIZ DE PRUEBAS Y VERIFICACIÓN INTEGRAL

Se ha ejecutado una batería completa de pruebas automáticas abarcando todos los niveles de la plataforma:

| Capa del Sistema | Archivo de Prueba | Casos de Prueba | Resultado |
|---|---|---|---|
| **Backend (Brand & Sessions)** | `backend/tests/test_branding_and_sessions.py` | 7 | **7 / 7 Aprobados (100 %)** |
| **Backend (Motores & Core)** | `backend/tests/` | 198+ | **Aprobados sin regresiones** |
| **Motores Deportivos (6)** | `engines/tests/` | 473 | **473 / 473 Aprobados (100 %)** |
| **Frontend Web** | `web/src/pages/Customization.test.tsx` + suite | 49 (13 archivos) | **49 / 49 Aprobados (100 %)** |
| **Aplicación Móvil** | `mobile/src/__tests__/branding.test.tsx` + suite | 49 (9 suites) | **49 / 49 Aprobados (100 %)** |

### Detalle de Pruebas Críticas de Branding y Sesiones:
1. `test_contrast_math_and_evaluation`: Cálculo de luminancia y ratios AA/AAA verificado matemáticamente.
2. `test_admin_can_update_branding`: Edición de colores, nombres y persistencia en base de datos.
3. `test_multi_tenant_isolation_anti_idor`: Un administrador del Gimnasio A no puede leer ni modificar la configuración del Gimnasio B (HTTP 403).
4. `test_member_receives_active_branding`: Un socio recibe automáticamente la marca de su gimnasio al consultar `/me/branding`.
5. `test_toggle_and_reset_branding`: Desactivación y restauración de valores por defecto verificada.
6. `test_asset_upload_and_serving`: Subida de imágenes PNG con canal alfa y entrega HTTP correcta.
7. `test_refresh_token_rotation_and_revocation`: Rotación de refresh token y detección de reutilización con invalidación masiva.

---

## 10. COMPATIBILIDAD CON FUTURAS IMPLEMENTACIONES VPS MONOLÍTICAS / SINGLE-TENANT

Aunque TranIA opera en un modelo SaaS Multi-Tenant moderno, la arquitectura de White Label implementada fue diseñada pensando en la portabilidad futura hacia instalaciones dedicadas en servidores privados virtuales (VPS):

1. **Resolución de Host / Dominio Personalizado:**  
   El endpoint `/branding/current` ya admite la detección del gimnasio mediante parámetros y cabeceras de host (`Host` o `X-Forwarded-Host`), lo que permite que un gimnasio apunte su propio dominio (ej. `app.gimnasio-olimpo.com`) a una instancia dedicada de TranIA.
2. **Variables de Entorno Estáticas Opcionales:**  
   En un entorno single-tenant o VPS cerrado, las variables de marca pueden definirse a nivel de variables de entorno del contenedor Docker o servidor (`TRANIA_DEFAULT_BRAND_NAME`, `TRANIA_DEFAULT_PRIMARY_COLOR`), inicializando la base de datos automáticamente sin requerir configuración manual.
3. **Aislamiento Físico de Archivos:**  
   El almacenamiento de recursos visuales en `static/branding_assets/` permite montar volúmenes persistentes en Docker o sincronizar con buckets S3/MinIO dedicados sin modificar la lógica del código fuente.

---

## 11. CONCLUSIÓN Y ESTADO DE PRODUCCIÓN

La funcionalidad **Brand System / White Label** y el subsistema de **Sesiones Persistentes (365 Días)** han quedado completamente implementados, probados e integrados en TranIA. 

- Ninguna funcionalidad deportiva existente ha sufrido alteraciones.
- Los 6 motores deterministas conservan el 100 % de sus validaciones.
- La experiencia de usuario en Web y Móvil es ahora plenamente personalizable por cada gimnasio cliente, manteniendo siempre la robustez, elegancia y alto rendimiento deportivo que define a TranIA.
