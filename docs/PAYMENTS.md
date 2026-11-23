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
| `stripe` | Stripe Checkout. Requiere `TRANIA_STRIPE_SECRET_KEY` y `TRANIA_STRIPE_WEBHOOK_SECRET`. | **Pensado para modo test** (ver abajo). Probada la forma de las peticiones, la verificación de firma (HMAC-SHA256, tolerancia 5 min) y los flujos de webhook con eventos firmados sintéticos; sin ejecutar aún contra Stripe. |

Configurar Stripe: crear clave secreta y un endpoint de webhook apuntando a `https://<api>/webhooks/stripe` con los eventos `checkout.session.completed` y `checkout.session.expired`.

## Varias suscripciones
Las tarifas tienen **categoría**: `access` (acceso al gimnasio), `classes` (bono de clases) y `addon` (extras: taquilla, entrenador personal…). Un socio puede tener a la vez una vigente de cada categoría; dentro de la misma categoría no se solapan. `access` y `classes` dan derecho a entrar y a reservar clases; `addon` no.

## Cobro recurrente y reembolsos (Stripe)
- **Renovación automática**: `POST /me/checkout {plan_id, recurring: true}` crea una Checkout Session en modo `subscription` (intervalo = `duration_days` días). El primer cobro activa la membresía como siempre y guarda el id de la suscripción. Cada ciclo posterior llega como `invoice.paid` (`billing_reason=subscription_cycle`) y `renew_subscription` registra un pago nuevo y encadena la membresía (idempotente por id de factura; si el importe no coincide con la tarifa no se activa y queda auditado).
- **Baja**: la baja programada del socio (`/me/memberships/{id}/cancel`) pone `cancel_at_period_end` en la suscripción de Stripe y «Deshacer baja» lo revierte; la cancelación inmediata del personal cancela la suscripción. Si Stripe falla se responde 502 y no se cambia nada en BD. `customer.subscription.deleted` desactiva `recurring`; `invoice.payment_failed` queda auditado.
- **Reembolsos**: `POST /payments/{id}/refund` ordena primero el reembolso a Stripe (`/v1/refunds`, con clave de idempotencia) para pagos con referencia `pi_…`/`in_…`; si Stripe falla (502) no se registra la devolución. Con el simulador no mueve dinero.
- Eventos de webhook a activar: `checkout.session.completed`, `checkout.session.expired`, `invoice.paid`, `invoice.payment_failed`, `customer.subscription.deleted`. Las llamadas fijan `Stripe-Version: 2024-06-20`.

## Probar con Stripe en MODO TEST (sin cuenta bancaria)
Una cuenta de Stripe en modo test no pide datos bancarios ni mueve dinero real.
1. Crea una cuenta en stripe.com y, en el panel, deja activado **Modo de prueba**. Copia la clave secreta `sk_test_…` (Desarrolladores → Claves API).
2. Instala la [Stripe CLI](https://stripe.com/docs/stripe-cli), haz `stripe login` y reenvía los webhooks a tu backend:
   `stripe listen --forward-to localhost:8000/webhooks/stripe --events checkout.session.completed,checkout.session.expired,invoice.paid,invoice.payment_failed,customer.subscription.deleted`
   Te imprime un secreto `whsec_…`.
3. Arranca el backend con `TRANIA_PAYMENT_PROVIDER=stripe`, `TRANIA_STRIPE_SECRET_KEY=sk_test_…` y `TRANIA_STRIPE_WEBHOOK_SECRET=whsec_…`, y activa el pago online del gimnasio.
4. Paga con la tarjeta de prueba `4242 4242 4242 4242` (cualquier fecha futura y CVC). Para simular el siguiente ciclo de una suscripción usa un *test clock* del panel (Billing → Test clocks) o `stripe trigger invoice.paid`. Rechazo: `4000 0000 0000 0002`.
5. Reembolsa desde Pagos en TranIA y comprueba en el panel de Stripe que aparece el reembolso.
Estado: la forma de las peticiones, firmas y flujos está cubierta por tests con Stripe simulado; **aún no se ha ejecutado contra la API de Stripe real** (falta hacer los pasos de arriba con claves de test).

## Limitaciones conocidas (no implementadas)
- **Stripe Connect**: se usa una única cuenta de plataforma; el reparto de cobros a cada gimnasio requeriría Connect.
- Reintentos de cobro fallido (dunning) y avisos al socio: hoy solo se audita `invoice.payment_failed`.
- Impuestos automáticos (Stripe Tax). Las facturas PDF/imprimibles de TranIA sí existen.

## Profesores de clase
Cada clase tiene un **profesor habitual**; las sesiones lo heredan y se puede sustituir por sesión. Se impide que un profesor tenga dos sesiones solapadas (409). `PATCH /schedules/{id}` cambia profesor, sala, aforo u horario; si sube el aforo avanza la lista de espera. `POST /schedules/recurring` crea series semanales en la hora local del gimnasio (correcto en cambios de horario) con semántica todo-o-nada. `POST /classes/{id}/reassign-trainer` relevo masivo de futuras sesiones. `GET /employees/{id}/schedule` y `/me/teaching` dan la agenda del profesor.
