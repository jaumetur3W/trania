# Pagos online y suscripciones

## Flujo de compra (socio)
1. `POST /me/checkout {plan_id}` crea un **Payment pendiente** y una **CheckoutSession** en el proveedor. No se crea ninguna membresía todavía.
2. El socio paga en la página **alojada por el proveedor** (TranIA nunca ve ni almacena datos de tarjeta).
3. El proveedor confirma: `checkout.session.completed` llega al webhook firmado `POST /webhooks/stripe`. Solo entonces se marca el pago como cobrado y se crea la membresía (`checkout.fulfill`).
4. La activación es **idempotente** (bloqueo de fila + estado `completed`) y comprueba que **el importe cobrado coincide** con el del pago; si no, el pago pasa a `failed` y no se activa nada.
5. Si ya existe una suscripción de la misma categoría, la nueva empieza al día siguiente de que termine la vigente (renovación encadenada).

## Proveedores
| `TRANIA_PAYMENT_PROVIDER` | Uso | Estado |
|---|---|---|
| `dev` | Simulador local con pantalla de confirmación/rechazo. **No cobra.** Prohibido con `TRANIA_ENV=production`. | Probado |
| `stripe` | Stripe Checkout. Requiere `TRANIA_STRIPE_SECRET_KEY` y `TRANIA_STRIPE_WEBHOOK_SECRET`. | **No verificado contra Stripe real**: probada la forma de la petición, la verificación de firma (HMAC-SHA256, tolerancia 5 min) y el flujo del webhook con eventos firmados sintéticos. |

Configurar Stripe: crear clave secreta y un endpoint de webhook apuntando a `https://<api>/webhooks/stripe` con los eventos `checkout.session.completed` y `checkout.session.expired`.

## Varias suscripciones
Las tarifas tienen **categoría**: `access` (acceso al gimnasio), `classes` (bono de clases) y `addon` (extras: taquilla, entrenador personal…). Un socio puede tener a la vez una vigente de cada categoría; dentro de la misma categoría no se solapan. `access` y `classes` dan derecho a entrar y a reservar clases; `addon` no.

## Limitaciones conocidas (no implementadas)
- **Cobro recurrente automático** (domiciliación/Stripe Subscriptions): hoy cada periodo se compra o renueva explícitamente.
- **Stripe Connect**: se usa una única cuenta de plataforma; el reparto de cobros a cada gimnasio requeriría Connect.
- Reembolsos online (la devolución se registra en TranIA pero no ordena el reembolso a Stripe).
- Impuestos automáticos y facturas PDF.

## Profesores de clase
Cada clase tiene un **profesor habitual**; las sesiones lo heredan y se puede sustituir por sesión. Se impide que un profesor tenga dos sesiones solapadas (409). `PATCH /schedules/{id}` cambia profesor, sala, aforo u horario; si sube el aforo avanza la lista de espera. `POST /schedules/recurring` crea series semanales en la hora local del gimnasio (correcto en cambios de horario) con semántica todo-o-nada. `POST /classes/{id}/reassign-trainer` relevo masivo de futuras sesiones. `GET /employees/{id}/schedule` y `/me/teaching` dan la agenda del profesor.
