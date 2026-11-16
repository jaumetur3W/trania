# Base de datos (Fase 1)
Migraciones: `backend/alembic/versions/`. Esquema reproducible: `alembic upgrade head` (o `alembic upgrade head --sql`).

| Tabla | Notas |
|---|---|
| gyms | tenant; `slug` único con CHECK de formato; `is_active`/`deactivated_at`; `settings` JSONB |
| roles / permissions / role_permissions | RBAC sembrado (4 roles, 11 permisos) |
| users | `gym_id` NULL solo para SUPERADMIN (validado en servicio); índice único `lower(email)` parcial `WHERE deleted_at IS NULL`; baja lógica `deleted_at` |
| audit_logs | append-only; FK `SET NULL`; índice `(gym_id, created_at)` |

Todas las tablas usan PK UUID (salvo catálogos y audit_logs), timestamps `timestamptz` y convención de nombres de constraints.

## Fase 2 (migración 0002)
`employees`, `members` (código QR opaco rotable `access_code`), `membership_plans`, `memberships` (precio congelado; caducidad derivada de fechas), `payments` (céntimos, sin datos de tarjeta, devolución parcial), `invoices` (número único por gimnasio), `rooms`, `equipment`, `equipment_events`, `classes`, `schedules`, `bookings` (índice único parcial: una reserva viva por socio y sesión), `attendance`, `access_logs`.
Todas con `gym_id` y CHECK de estados. La coherencia entre gimnasios de las FKs se valida en la capa de servicio (`core/tenancy.get_in_gym`).
Pendiente (fases posteriores): ejercicios, entrenamientos, antropometría, recuperación, recomendaciones, adaptación, suscripciones SaaS.

## Migración 0003
`membership_plans.category` y `memberships.category` (access/classes/addon), `classes.default_trainer_id`, `schedules.series_id` (recurrencia), `checkout_sessions` (compra online; `payment_id` único, `(provider, provider_session_id)` único). Permiso nuevo `checkout:self` (MEMBER).

## Migración 0004
`muscle_groups` (catálogo), `exercises` (gym_id NULL = global; índices únicos parciales de slug), `sport_profiles` (1 por socio, `health_data_consent_at` obligatorio), `workout_plans` (índice único parcial: **una rutina activa por socio**; guarda instantánea de entradas, razonamiento y avisos en JSONB), `workout_sessions` (días planificados; en Fase 4 registrarán la ejecución) y `workout_exercises`. Permisos nuevos: `exercises:read/manage`, `sport:read/write`, `workouts:read/generate/self`.

## Migraciones 0005–0007
- **0005** fotos: `members.photo_path` (sustituye a `photo_url`), `users.avatar_path`.
- **0006** `users.password_changed_at`: los tokens emitidos antes de ese instante se rechazan (cambio/restablecimiento de contraseña).
- **0007** seguimiento: `workout_logs` (índice único parcial: una sesión abierta por socio), `exercise_logs` (instantánea de lo previsto), `sets` (CHECK de rangos), `personal_records`, `recommendations` (estado pending/applied/dismissed/superseded).
- **0008** antropometría y recuperación: `body_measurements` (peso, grasa, perímetros corporales) y `recovery_checkins` (sueño, agujetas, estrés, energía, pulso).
- **0009** producto comercial y cuotas SaaS: `gyms.plan_tier` ('free', 'pro', 'elite') y `gyms.plan_expires_at` para control de planes comerciales multi-tenant.
- **0017** elimina `ai_conversations`, `ai_messages` y `ai_usage_logs` (historial de chat y cuotas del antiguo Coach IA/LLM). El `downgrade` recrea las tablas **vacías**; los datos no se recuperan.
- **0018** `workout_logs.source` (`app`/`free`/`import`) y `external_key` (único por socio cuando no es nulo) para entrenamiento libre e importación idempotente de historial.
- **0019** `gyms.kind` (`gym`/`personal`) y plan `personal`: espacios personales para entrenar sin gimnasio (ver `docs/PERSONAL_MODE.md`). El `downgrade` convierte esos espacios en gimnasios `free`, sin borrar datos.
