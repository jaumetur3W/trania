# Entrenar sin gimnasio (cuenta personal)

TranIA se puede usar sin pertenecer a ningún gimnasio ni tener membresía: rutinas deterministas, registro de series, progreso, autorregulación, readiness, explicabilidad, entrenamiento libre, Smart Swap, volumen semanal e importación/exportación de historial.

## Modelo: un espacio personal por persona
Todo el esquema cuelga de `gym_id` (NOT NULL) y el aislamiento entre tenants depende de ello. En lugar de hacerlo nulable en una docena de tablas, cada persona independiente recibe su **propio tenant** (`gyms.kind = 'personal'`, plan `personal`) en el que es el **único socio** y no hay personal. Así el entrenamiento funciona con el mismo código que en un gimnasio y el aislamiento no cambia.

- **Privado**: el tenant personal no aparece en `/onboarding/gyms` (catálogo público), ni en `GET /gyms` de superadmin, ni se puede usar como destino de `/onboarding/join`. Otro usuario recibe 404 al pedirlo. No se copia el email a la ficha del tenant.
- **Plan `personal`** (interno, 0 €): `exercises`, `basic_training`, `intelligence`, `tracking`, `explainability`, `wellness`. Un gimnasio no puede contratarlo (`GYM_PLAN_TIERS`).
- **Sin inventario de material**: Smart Swap considera disponible todo el material y se limita a lo que el perfil deportivo declara.

## Cómo se crea
- `POST /auth/register` con `account_type: "independent"` crea la cuenta **y** su espacio (por defecto sigue siendo `"gym"`: usuario sin gimnasio que se une pagando, comportamiento anterior).
- `POST /me/personal/activate` (idempotente) para quien ya tiene cuenta sin gimnasio. Si tenía un intento abandonado de unirse a un gimnasio (socio `inactive`), se descarta y sus checkouts abiertos se anulan. Devuelve 409 si ya pertenece a un gimnasio y 403 si no es una cuenta de socio.
- `GET /auth/me` devuelve `account_type`: `personal` · `gym` · `null` (sin espacio aún). Las apps lo usan para ocultar lo que solo existe en un gimnasio.

## Qué cambia en las apps
- **Web**: el registro ofrece «Entrenar por mi cuenta» (por defecto) o «Unirme a un gimnasio»; la pantalla «Únete a un gimnasio» tiene «Entrenar sin gimnasio». Para cuentas personales el inicio no pide ni muestra membresía, QR de acceso, clases ni suscripción; el perfil oculta «Membresía y Pagos» y no se abre el asistente de alta en gimnasio.
- **Mobile**: nuevo registro en la pantalla de acceso (siempre cuenta independiente, contraseña ≥ 12 caracteres); inicio, Entrenar y Perfil sin elementos de gimnasio.

## Límites conocidos
- **No se puede pasar después a un gimnasio con la misma cuenta**: `/onboarding/join` devuelve 403 a quien ya tiene espacio personal. Moverlo implicaría reasignar `gym_id` en todas las tablas del socio (y decidir qué pasa con los ejercicios propios); no está implementado.
- El plan `personal` es gratuito: no hay todavía una modalidad de pago individual.
- El registro público no tiene límite de altas por IP (solo el login lo tiene); conviene añadirlo antes de abrirlo en producción. Cada alta crea una fila en `gyms`.
- Migración `0019`: el `downgrade` no borra datos; los espacios personales pasan a ser gimnasios `free` normales (y quedarían visibles como tales).
