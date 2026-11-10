# Roadmap
- [x] Fase 1 – Fundación: estructura, backend, BD+migraciones, auth, gimnasios, usuarios, roles, web mínima.
- [x] Fase 2 – Gestión (backend completo + UI web): socios, empleados/entrenadores (horarios laborales y permisos finos), tarifas y membresías (alta, renovación, cancelación), pagos (cobro, devolución parcial, factura numerada, PDF imprimible según RD 1619/2012, informe), instalaciones y equipamiento (averías/mantenimiento), clases, sesiones, recurrencia semanal, reservas con lista de espera, asistencia, acceso por QR, panel con KPIs y tendencias, vista del socio.
  - Añadido tras Fase 2: pago online (Stripe Checkout + simulador), suscripciones por categoría, profesores por clase, edición de sesiones y recurrencia (ver `docs/PAYMENTS.md`).
  - Pendiente de Fase 2: pasarela de pago real (validación en producción con Stripe Connect / suscripciones automáticas).
- [x] Fase 3 – Inteligencia deportiva: biblioteca de ejercicios (global + propia), perfil deportivo con consentimiento, generador de rutinas con decisiones explicadas, periodización mesocíclica con sobrecarga progresiva y deloads, persistencia y pantallas (ver `docs/INTELLIGENCE.md`).
- [x] Fase 4 – Seguimiento y progresión: sesiones, series, marcas personales, temporizador, sustitución de ejercicios, autorregulación diaria por fatiga y motor de progresión con recomendaciones explicadas (ver `docs/TRACKING.md`), incluyendo registro y ejecución de series en la app móvil.
- [x] Fase 5 – Antropometría, recuperación y adaptación: medidas, tendencia, cuestionario diario de recuperación en web y app móvil, estado de adaptación y gráficas interactivas de evolución (ver `docs/WELLNESS.md`).
- [x] Fase 6 – Producto comercial (planes FREE/PRO/ELITE) y RGPD:
  - Planes SaaS para gimnasios: FREE (hasta 50 socios, 2 entrenadores, gestión esencial), PRO (hasta 250 socios, 10 entrenadores, inteligencia deportiva, tracking y wellness), ELITE (socios y entrenadores ilimitados, analítica avanzada). Control activo de cuotas y bloqueo automático por límite de plan.
  - RGPD integral: exportación de datos estructurados para portabilidad (Art. 20) y derecho al olvido/supresión (Art. 17) con anonimización de identidad y desvinculación legal de facturación.
  - Indicador de consumo de plan y exportador RGPD en la interfaz web.
Transversal pendiente: tests e2e de navegador y validación en producción de pagos recurrentes automáticos.
