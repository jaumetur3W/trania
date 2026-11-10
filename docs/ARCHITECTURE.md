# Arquitectura

Monolito modular: un solo despliegue de API, módulos con responsabilidades separadas.

```
mobile (Expo) ─┐
               ├─ HTTPS/JSON ─> backend/app (FastAPI) ──> PostgreSQL
web (React)  ──┘                  ├ core/      config, db, seguridad, permisos, auditoría
                                  ├ models/    SQLAlchemy
                                  └ modules/   health, auth, gyms, users (+ futuros: members, billing, training…)
engines/ (puro Python, sin web ni BD) ── invocado por el backend (Fases 3-5)
```
- Cada módulo: `schemas.py` (Pydantic) + `router.py` (+ `service.py` cuando crezca).
- **Multi-tenant**: todo dato cuelga de `gym_id`. Regla central `can_access_gym` (core/deps.py); fuera de ámbito → 404.
- **Autorización** en backend: `require(Permission…)`; mapa único en `core/permissions.py`, sembrado en BD por migración y verificado por test.
- **Auth**: JWT HS256 con `sub = users.id`. `local` (emite TranIA) o `supabase` (verifica JWT de Supabase). Ver ADR 0002.
