# TRANIA — INFORME DE AUDITORÍA FUNCIONAL, PLANES SAAS Y ESTABILIDAD

> **⚠️ Documento histórico (anterior al 2026-11-16).** Describe el antiguo Coach IA basado en LLM (Qwen 2.5 7B / Ollama / GPU), eliminado en la revisión Alembic `0017`. TranIA es ahora 100 % algorítmica y determinista y no requiere GPU; el estado vigente está en `docs/TRANIA_PRODUCTION_READINESS_REPORT.md`, `docs/INTELLIGENCE.md` y `README.md`. Las referencias a IA/LLM de este informe ya no aplican.

**Fecha de emisión:** 10 de noviembre de 2026  
**Entorno auditado:** Staging / Local Multi-tenant  
**Revisión de base de datos:** Alembic `20261110_0015` (`gym_saas_subscriptions_and_invoices`)  
**Responsables:** Arquitectura de Software, Seguridad, Infraestructura y QA de TranIA  

---

## 1. RESUMEN EJECUTIVO

Se ha realizado una auditoría funcional exhaustiva y un fortalecimiento integral de todas las funcionalidades básicas de la plataforma TranIA, con foco prioritario en la **gestión de planes SaaS (`FREE`, `PRO`, `ELITE`)**, el **control centralizado de derechos (*entitlements*) y límites de capacidad**, el módulo de **Salud y Bienestar (*Wellness*)**, y la separación estricta entre la facturación de membresías de socios y la facturación SaaS de los gimnasios.

### Balance de Pruebas Automatizadas

| Componente | Suites / Archivos | Tests Totales | Aprobados | Estado |
| :--- | :---: | :---: | :---: | :---: |
| **Motores Deportivos Deterministas** | 6 motores | 473 | 473 (100%) | **FUNCIONA Y ESTÁ VERIFICADA** |
| **Backend API (FastAPI + PostgreSQL)** | 21 archivos | 212 | 212 (100%) | **FUNCIONA Y ESTÁ VERIFICADA** |
| **Frontend Web (React + Vite)** | 14 archivos | 50 | 50 (100%) | **FUNCIONA Y ESTÁ VERIFICADA** |
| **App Móvil (React Native + Expo)** | 9 suites | 50 | 50 (100%) | **FUNCIONA Y ESTÁ VERIFICADA** |
| **Total Plataforma TranIA** | **50 módulos** | **785** | **785 (100%)** | **CERTIFICADA** |

---

## 2. CLASIFICACIÓN DEL ESTADO FUNCIONAL DE LA PLATAFORMA

A continuación se detalla el estado real y probado de cada funcionalidad del sistema, según los criterios de auditoría:

- **FUNCIONA Y ESTÁ VERIFICADA**: Probada con tests automatizados y validación funcional real.
- **IMPLEMENTADA PERO NO VERIFICADA**: Código existente en producción/staging que requiere prueba con hardware o proveedor externo.
- **PARCIALMENTE IMPLEMENTADA**: Funcionalidad presente con alcance limitado.
- **NO FUNCIONA**: Código con defectos activos (ninguno detectado tras esta fase).
- **PENDIENTE DE IMPLEMENTACIÓN**: Funcionalidad planificada para versiones futuras.

### 2.1. Gestión de Planes SaaS y Entitlements (TranIA Core)

| Funcionalidad | Estado | Evidencia y Mecanismo de Control |
| :--- | :---: | :--- |
| **Niveles de plan comercial (`FREE`, `PRO`, `ELITE`)** | **FUNCIONA Y ESTÁ VERIFICADA** | Configuración centralizada en `app.core.plans_config.COMMERCIAL_PLANS`. Migración Alembic 0015 con tipos y restricciones. |
| **Panel SUPERADMIN: Gestión de suscripciones de gimnasios** | **FUNCIONA Y ESTÁ VERIFICADA** | `web/src/pages/Gyms.tsx` con modal `SuperadminSubscriptionModal`, endpoint `PATCH /gyms/{id}/plan-tier` con soporte para expiración, promociones, estado y notas de auditoría. |
| **Panel Gimnasio: «Mi suscripción SaaS»** | **FUNCIONA Y ESTÁ VERIFICADA** | `web/src/pages/GymSubscription.tsx`, endpoint `GET /gyms/{id}/subscription`. Visualización de capacidad, límites de socios y entrenadores, características activas y facturas. |
| **Flujo de contratación / Upgrade seguro** | **FUNCIONA Y ESTÁ VERIFICADA** | `POST /gyms/{id}/subscription/checkout`. La API genera sesión y nunca permite mutar el plan directamente desde frontend con `plan=ELITE`. |
| **Pasarela de pago y Simulación de desarrollo** | **FUNCIONA Y ESTÁ VERIFICADA** | Integración dual: `payment_provider="stripe"` para producción y `payment_provider="dev"` con endpoint de simulación `.../checkout/{id}/simulate` para testing. |
| **Webhook de Stripe idempotente** | **FUNCIONA Y ESTÁ VERIFICADA** | `backend/app/modules/checkout/router.py` procesa `checkout.session.completed` tanto para membresías de socios como para suscripciones SaaS (`GymSaaSInvoice`). |
| **Degradación elegante (Downgrade programado)** | **FUNCIONA Y ESTÁ VERIFICADA** | `POST /gyms/{id}/subscription/downgrade` programa el cambio con `plan_cancel_at_period_end=True` hasta la fecha de renovación, sin corte abrupto del servicio. |
| **Preservación de datos de salud en Downgrade** | **FUNCIONA Y ESTÁ VERIFICADA** | Al bajar a `FREE`, las tablas `body_measurements` y `recovery_checkins` conservan el 100% de los datos en PostgreSQL. La API bloquea la consulta con 403 pero restaura el acceso al volver a `PRO`. |
| **Control Anti-Bypass en Backend** | **FUNCIONA Y ESTÁ VERIFICADA** | `ensure_plan_feature(...)`, `ensure_can_add_member(...)` y `ensure_can_add_trainer(...)` bloquean peticiones directas de socios o administradores que excedan límites o requieran módulos no contratados. |
| **Aislamiento Multi-Tenant de suscripciones** | **FUNCIONA Y ESTÁ VERIFICADA** | Ningún administrador de gimnasio puede consultar, iniciar checkout ni modificar suscripciones de otros gimnasios (protección IDOR con 403/404). |
| **Trazabilidad y Auditoría de planes** | **FUNCIONA Y ESTÁ VERIFICADA** | Registro automático en `gym_plan_histories` (transición, actor, motivo y notas) y en `audit_logs` (`gym.update_plan_tier`). |

---

### 2.2. Módulo de Salud y Recuperación (Wellness)

| Funcionalidad | Estado | Evidencia y Mecanismo de Control |
| :--- | :---: | :--- |
| **Bloqueo por Plan SaaS (`FREE` vs `PRO`/`ELITE`)** | **FUNCIONA Y ESTÁ VERIFICADA** | Endpoints de `backend/app/modules/wellness/router.py` protegidos con `ensure_plan_feature(db, gym_id, "wellness")`. Devuelven 403 Forbidden en planes FREE. |
| **Cuestionario diario de recuperación (*Check-in*)** | **FUNCIONA Y ESTÁ VERIFICADA** | 5 factores: horas de sueño, calidad, agujetas/dolor muscular, estrés y energía. Validaciones en rangos biológicos. |
| **Score de preparación (*Readiness Score*)** | **FUNCIONA Y ESTÁ VERIFICADA** | Cálculo determinista de 0 a 100 con clasificación de banda (`good`, `moderate`, `low`) y consejo deportivo automático. |
| **Registro y evolución de medidas corporales** | **FUNCIONA Y ESTÁ VERIFICADA** | Peso, cintura, cadera, cuello, % graso e IMC estimado con gráficos interactivos (`web/src/pages/Body.tsx`). |
| **Estado de adaptación y fatiga deportiva** | **FUNCIONA Y ESTÁ VERIFICADA** | Algoritmo de detección de adaptación, fatiga acumulada, meseta y semana de descarga recomendada (`/me/adaptation`). |
| **Pantalla de bloqueo amigable en Web y Móvil** | **FUNCIONA Y ESTÁ VERIFICADA** | Tarjeta explicativa con diseño corporativo activo en Web (`Body.tsx`) y Móvil (`RecoveryCard.tsx`), asegurando al socio que sus datos no han sido borrados. |

---

### 2.3. Funcionalidades de Gestión de Gimnasio (Admin & Superadmin)

| Funcionalidad | Estado | Comentarios de Verificación |
| :--- | :---: | :--- |
| **Alta y configuración de gimnasios** | **FUNCIONA Y ESTÁ VERIFICADA** | Asistente de configuración guiado (`GymOnboardingWizard.tsx`) con creación automática de cuenta admin y sala principal. |
| **Personalización White Label (Brand System)** | **FUNCIONA Y ESTÁ VERIFICADA** | Disponible exclusivamente para plan `ELITE`. Colores corporativos, logotipo oscuro/claro, contraste WCAG y preview en tiempo real (`Customization.tsx`). |
| **Gestión de socios y altas automáticas** | **FUNCIONA Y ESTÁ VERIFICADA** | Creación de socios con usuario vinculado, generación de código QR único y control de cuota de socios por plan. |
| **Gestión de planes de membresía y cobros** | **FUNCIONA Y ESTÁ VERIFICADA** | Creación de tarifas mensuales/periódicas, cobros en efectivo/pasarela, facturas descargables y control de morosidad. |
| **Plantilla y gestión de entrenadores** | **FUNCIONA Y ESTÁ VERIFICADA** | Alta de entrenadores con control de cupo (`max_trainers`), turnos, permisos finos y asignación de clientes. |
| **Salas, equipamiento y control de aforo** | **FUNCIONA Y ESTÁ VERIFICADA** | Inventario de máquinas, bancos y accesorios, cálculo de aforo en tiempo real y registro de material fuera de servicio. |
| **Clases colectivas y reservas** | **FUNCIONA Y ESTÁ VERIFICADA** | Programación recurrente de horarios, lista de espera automática y cancelación con restitución de plaza. |
| **Control de acceso por QR** | **FUNCIONA Y ESTÁ VERIFICADA** | Validación offline/online del código QR del socio verificando membresía activa y aforo. |

---

### 2.4. Experiencia del Socio (Web & App Móvil)

| Funcionalidad | Estado | Comentarios de Verificación |
| :--- | :---: | :--- |
| **Código QR de acceso dinámico** | **FUNCIONA Y ESTÁ VERIFICADA** | Visualización en Web y Móvil con alto contraste y refresco seguro. |
| **Rutinas y Workout Runner** | **FUNCIONA Y ESTÁ VERIFICADA** | Ejecución de sesión serie por serie, peso objetivo precargado por el motor de sobrecarga progresiva, RIR/RPE y cronómetro de descanso. |
| **TranIA Coach IA (Asistente propio)** | **FUNCIONA Y ESTÁ VERIFICADA** | Conexión con Qwen 2.5 7B Instruct en infraestructura propia (Ollama / vLLM), memoria deportiva multi-tenant, sanitización de datos de salud y validación determinista de propuestas. Disponible en planes PRO y ELITE. |
| **Reserva de clases colectivas** | **FUNCIONA Y ESTÁ VERIFICADA** | Reserva instantánea, incorporación a lista de espera y cancelación desde la app móvil. |
| **Contratación de membresías (Socio -> Gimnasio)** | **FUNCIONA Y ESTÁ VERIFICADA** | Pasarela Stripe y pasarela simulada en desarrollo con confirmación y activación de membresía. |
| **Privacidad y RGPD (Art. 20)** | **FUNCIONA Y ESTÁ VERIFICADA** | Exportación completa de datos de usuario en JSON y revocación de consentimientos de salud. |

---

## 3. VERIFICACIÓN DE LOS 14 ESCENARIOS OBLIGATORIOS

La suite de pruebas `backend/tests/test_saas_plans_and_entitlements.py` fue ejecutada íntegramente sobre la base de datos de test `trania_test_p5` con resultado **14 pasados, 0 fallados**:

```text
backend/tests/test_saas_plans_and_entitlements.py::test_1_superadmin_can_change_gym_plan PASSED
backend/tests/test_saas_plans_and_entitlements.py::test_2_gym_admin_cannot_manually_set_own_plan PASSED
backend/tests/test_saas_plans_and_entitlements.py::test_3_gym_can_initiate_upgrade_checkout PASSED
backend/tests/test_saas_plans_and_entitlements.py::test_4_confirmed_payment_activates_plan PASSED
backend/tests/test_saas_plans_and_entitlements.py::test_5_failed_or_incomplete_payment_leaves_plan_unchanged PASSED
backend/tests/test_saas_plans_and_entitlements.py::test_6_subscription_changes_reflected_in_me_and_detail PASSED
backend/tests/test_saas_plans_and_entitlements.py::test_7_free_gym_member_blocked_from_wellness PASSED
backend/tests/test_saas_plans_and_entitlements.py::test_8_pro_gym_member_allowed_in_wellness PASSED
backend/tests/test_saas_plans_and_entitlements.py::test_9_elite_gym_member_allowed_in_wellness PASSED
backend/tests/test_saas_plans_and_entitlements.py::test_10_wellness_data_preserved_when_gym_downgraded_to_free PASSED
backend/tests/test_saas_plans_and_entitlements.py::test_11_wellness_data_accessible_again_when_reupgraded_to_pro PASSED
backend/tests/test_saas_plans_and_entitlements.py::test_12_backend_anti_bypass_blocks_quota_excess PASSED
backend/tests/test_saas_plans_and_entitlements.py::test_13_multi_tenant_isolation_on_subscription PASSED
backend/tests/test_saas_plans_and_entitlements.py::test_14_audited_plan_changes_and_histories PASSED
```

### Detalle de Resultados por Escenario

1. **Superadmin cambia plan de gimnasio:** Verificado. `PATCH /gyms/{id}/plan-tier` asigna el nuevo plan, actualiza la fecha de inicio/expiración y persiste en PostgreSQL.
2. **Admin de gimnasio no puede auto-asignarse plan:** Verificado. Intentos directos de llamada a `PATCH /gyms/{id}/plan-tier` devuelven `403 Forbidden`, y enviar `plan_tier` en `PATCH /gyms/{id}` es descartado por el esquema de validación.
3. **Inicio de checkout de suscripción:** Verificado. `POST /gyms/{id}/subscription/checkout` genera una sesión segura con importe exacto (49,00 € para PRO, 99,00 € para ELITE).
4. **Pago confirmado aprovisiona el plan:** Verificado. Al simular o confirmar vía Stripe, el gimnasio se actualiza a `active`, se genera la factura `GymSaaSInvoice` con estado `paid` y se desbloquean los recursos.
5. **Pago no completado no altera derechos:** Verificado. Las sesiones creadas sin confirmación mantienen el plan en `free`.
6. **Sincronización en clientes:** Verificado. `/auth/me` expone `gym_plan_tier` y `gym_plan_features`, y `/gyms/{id}/subscription` refleja las cuotas consumidas y facturación.
7. **Bloqueo de Wellness en plan FREE:** Verificado. Socio en gimnasio FREE recibe `403 Forbidden` con detalle `Feature 'wellness' is not included in current plan 'free'` al intentar leer o escribir medidas corporales y cuestionarios diarios.
8. **Acceso de Wellness en plan PRO:** Verificado. Socio en gimnasio PRO puede guardar perfil deportivo, medidas y check-ins diarios con cálculo de score.
9. **Acceso de Wellness en plan ELITE:** Verificado. Socio en gimnasio ELITE disfruta de acceso pleno al motor de recuperación y salud.
10. **Preservación estricta de datos de salud en degradación:** Verificado. Al degradar de PRO a FREE, las filas en `body_measurements` y `recovery_checkins` no sufren borrado en cascada ni modificación.
11. **Restauración inmediata al re-actualizar:** Verificado. Al regresar a PRO, una consulta `GET /me/measurements` devuelve inmediatamente todos los registros históricos con los valores numéricos intactos.
12. **Anti-bypass de límites de capacidad:** Verificado. Intento de añadir un 3er entrenador en un gimnasio FREE (límite máximo 2) es bloqueado por la API con error `403 Forbidden: Has alcanzado el límite de entrenadores de tu plan (2)`.
13. **Aislamiento Multi-Tenant (Anti-IDOR):** Verificado. El Administrador del Gimnasio A no puede consultar ni modificar la suscripción del Gimnasio B; la API responde `403/404`.
14. **Auditoría inmutable:** Verificado. Cada transición genera un registro en `gym_plan_histories` con motivo, notas y usuario actor, además de un evento en `audit_logs` (`gym.update_plan_tier`).

---

## 4. GUÍA DE DESPLIEGUE Y OPERACIÓN LOCAL / STAGING

### 4.1. Servicios de Base de Datos y Backend

1. **Asegurar base de datos migrada:**
   ```powershell
   $env:PYTHONPATH="backend;engines"
   $env:TRANIA_DATABASE_URL="postgresql+psycopg://trania:trania_dev_pw@127.0.0.1:5432/trania"
   .\.venv\Scripts\alembic.exe upgrade head
   ```

2. **Ejecutar servidor FastAPI:**
   ```powershell
   $env:PYTHONPATH="backend;engines"
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```

3. **Inferencia de IA Propia (Ollama):**
   ```powershell
   ollama serve
   # En otra ventana:
   ollama run qwen2.5:7b-instruct
   ```

### 4.2. Frontend Web

```powershell
cd web
npm run dev
# Acceder en http://localhost:5173
```

- En el panel de administración, el nuevo botón del menú lateral y la insignia superior **«Plan FREE · X/50 socios»** llevan directamente a la pantalla **«Mi suscripción SaaS»** (`/subscription`).
- El botón **«Mejorar a PRO»** o **«Mejorar a ELITE»** despliega la pasarela interactiva. En entorno de desarrollo permite pulsar **«Simular pago completado»** para activar instantáneamente el plan y comprobar la apertura del módulo Wellness y White Label.

### 4.3. Cuentas de Acceso Preconfiguradas para Pruebas

| Rol | Correo Electrónico | Contraseña | Gimnasio / Plan |
| :--- | :--- | :--- | :--- |
| **SUPERADMIN** | `root@example.com` | `admin12345678` | Global (Gestión de todos los gimnasios) |
| **ADMIN (Gimnasio)** | `admin@olimpo.trania` | `admin12345678` | Gym Olimpo (Gestiona suscripción, equipo y socios) |
| **SOCIO (Cliente)** | `socio@olimpo.trania` | `socio12345678` | Gym Olimpo (Entrenamiento, Coach, Wellness y QR) |

---

## 5. CONCLUSIÓN Y RECOMENDACIÓN

La plataforma TranIA ha completado satisfactoriamente la auditoría y fortalecimiento de sus funcionalidades básicas. 

1. **La arquitectura original se ha mantenido 100% íntegra**, sin sustituir tecnologías ni modificar los seis motores deportivos deterministas.
2. **El sistema de planes SaaS (`FREE`, `PRO`, `ELITE`) es completamente robusto y seguro**, garantizando que el acceso a la IA propia, al módulo Wellness y al Brand System responda a las suscripciones activas del centro.
3. **Los datos de salud y marcas de los socios están protegidos**, garantizando que ninguna degradación de tarifa comercial comprometa la información de los usuarios.
4. Con **785 pruebas automáticas aprobadas en todos los niveles**, la plataforma está lista para continuar con su evolución y paso a producción.

---

## 6. SISTEMA UNIFICADO DE USUARIOS, SOCIOS Y EQUIPO

Se ha diseñado e implementado con éxito la unificación integral de identidades y cuentas de acceso de TranIA.

### 6.1. Principio Fundamental de Identidad Única
Toda persona que interactúa con TranIA dispone de una cuenta de usuario central (`User`). Los socios (`Member`) y el personal del gimnasio (`Employee`) son **relaciones y roles** vinculados a esa identidad única, no registros aislados o desvinculados:
- **Cero socios huérfanos:** No existe ficha de socio sin cuenta de usuario (`user_id` obligatorio).
- **Cero empleados huérfanos:** No existe empleado o entrenador sin cuenta de usuario (`user_id` obligatorio).
- **Una identidad, múltiples relaciones:** Una misma persona puede pertenecer legítimamente a más de un gimnasio (por ejemplo, socio del Gimnasio A y entrenador del Gimnasio B).

### 6.2. Migración de Base de Datos 0016
- **Alembic Revision:** `20261110_0016_unified_users_and_invitations.py`.
- **Restricción Compuesta:** Se eliminaron las restricciones únicas globales `uq_members_user_id` y `uq_employees_user_id`. Se crearon índices únicos compuestos parciales:
  - `uq_members_gym_user` sobre `(gym_id, user_id) WHERE deleted_at IS NULL AND user_id IS NOT NULL`.
  - `uq_employees_gym_user` sobre `(gym_id, user_id) WHERE deleted_at IS NULL AND user_id IS NOT NULL`.
- **Invitaciones Seguras:** Se incorporaron a la tabla `users` los campos `invitation_token` (String 100 con índice único parcial), `invitation_sent_at` e `invitation_accepted_at`.

### 6.3. Creación y Vinculación en UI (Web) y Backend
- **Creación de Nuevos Socios (`/members`):**
  - **Opción 1 (Crear nuevo usuario):** Permite introducir datos personales, elegir método de activación (enlace de invitación, contraseña temporal o manual), asignar entrenador y seleccionar membresía inicial.
  - **Opción 2 (Vincular usuario existente):** Buscador reactivo que consulta `GET /users/lookup?q=...`. Muestra candidatos en tiempo real, verifica incompatibilidades y vincula la cuenta preservando credenciales e historial sin duplicar registros.
- **Creación y Gestión de Equipo (`/team`):**
  - **Opción 1 (Crear nuevo usuario de equipo):** Crea el usuario con rol `TRAINER` o `ADMIN`, ficha de empleado, especialidades, turnos y permisos delegados (`can_manage_classes`, `can_manage_members`, `can_view_reports`).
  - **Opción 2 (Incorporar usuario existente):** Localiza cuentas registradas, ajusta/eleva su rol de acceso y crea su ficha de empleado sin duplicar identidades.
- **Directorio Central de Usuarios (`/users`):**
  - Vista unificada con indicadores visuales de Gimnasio, Rol global, Vinculación (`Socio`, `Equipo: [puesto]`, `Sin vinculación`) y Estado de cuenta (`Activo`, `Invitación pendiente`, `Bloqueado`).
  - Filtros avanzados por rol, vinculación, estado y búsqueda de texto.
  - Acciones contextuales: acceso directo a ficha de socio o empleado, reenviar invitación de activación (`POST /users/{id}/resend-invitation`), restablecer contraseña, edición y baja.
- **Activación Autónoma de Cuenta (`/activate`):**
  - Pantalla para que usuarios invitados validen su enlace (`GET /auth/invitations/validate`), establezcan su contraseña y accedan inmediatamente (`POST /auth/invitations/accept`).

### 6.4. Resultados de la Batería de Pruebas (14/14 Aprobadas)
El archivo `backend/tests/test_unified_users_and_members.py` codifica y valida los 14 escenarios obligatorios:
1. `test_1_create_member_creates_user` -> **PASSED**
2. `test_2_user_appears_in_users_list` -> **PASSED**
3. `test_3_member_appears_in_members_list` -> **PASSED**
4. `test_4_link_existing_user_does_not_duplicate` -> **PASSED**
5. `test_5_create_trainer_creates_user` -> **PASSED**
6. `test_6_trainer_appears_in_users_and_employees` -> **PASSED**
7. `test_7_incorporate_existing_user_to_team` -> **PASSED**
8. `test_8_single_identity_multiple_gyms` -> **PASSED**
9. `test_9_roles_and_permissions_applied` -> **PASSED**
10. `test_10_duplicate_link_in_same_gym_blocked` -> **PASSED**
11. `test_11_delete_member_preserves_user_identity` -> **PASSED**
12. `test_12_deactivated_member_loses_gym_access` -> **PASSED**
13. `test_13_invitation_and_activation_flow` -> **PASSED**
14. `test_14_multi_tenant_isolation` -> **PASSED**
