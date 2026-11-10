# Roadmap
- [x] Fase 1 – Fundación: estructura, backend, BD+migraciones, auth, gimnasios, usuarios, roles, web mínima.
- [x] Fase 2 – Gestión (backend completo + UI web): socios, empleados/entrenadores, tarifas y membresías (alta, renovación, cancelación), pagos (cobro, devolución parcial, factura numerada, informe), instalaciones y equipamiento (averías/mantenimiento), clases, sesiones, reservas con lista de espera, asistencia, acceso por QR, panel con KPIs y tendencias, vista del socio.
  - Añadido tras Fase 2: pago online (Stripe Checkout + simulador), suscripciones por categoría, profesores por clase, edición de sesiones y recurrencia (ver `docs/PAYMENTS.md`).
  - Pendiente de Fase 2: horarios laborales y permisos finos de empleados, recurrencia de clases, ficha deportiva del socio (Fase 3), PDF de facturas, pasarela de pago real, exportación/borrado RGPD.
- [x] Fase 3 – Inteligencia deportiva: biblioteca de ejercicios (global + propia), perfil deportivo con consentimiento, generador de rutinas con decisiones explicadas, persistencia y pantallas (ver `docs/INTELLIGENCE.md`).
- [x] Fase 4 – Seguimiento y progresión: sesiones, series, marcas personales, temporizador, sustitución de ejercicios y motor de progresión con recomendaciones explicadas (ver `docs/TRACKING.md`). Pendiente: registro de series en la app móvil.
- [x] Fase 5 – Antropometría, recuperación y adaptación: medidas, tendencia, cuestionario diario, estado de adaptación (ver `docs/WELLNESS.md`). Pendiente: gráficas y móvil.
- [ ] Fase 6 – Producto comercial (planes FREE/PRO/ELITE).
Transversal pendiente: app móvil real (solo tokens + scaffold), consentimientos RGPD, rate limiting, tests e2e de navegador.
