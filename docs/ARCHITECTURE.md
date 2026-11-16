# Arquitectura

Monolito modular: un solo despliegue de API, módulos con responsabilidades separadas.

```
mobile (Expo) ─┐
               ├─ HTTPS/JSON ─> backend/app (FastAPI) ──> PostgreSQL
web (React)  ──┘                  ├ core/      config, db, seguridad, permisos, auditoría
                                  ├ models/    SQLAlchemy
                                  └ modules/   health, auth, gyms, users, members, billing, training, tracking, wellness, explain…
engines/ (puro Python, sin web ni BD) ── invocado por el backend
```
- Cada módulo: `schemas.py` (Pydantic) + `router.py` (+ `service.py` cuando crezca).
- **Multi-tenant**: todo dato cuelga de `gym_id`. Regla central `can_access_gym` (core/deps.py); fuera de ámbito → 404.
- **Autorización** en backend: `require(Permission…)`; mapa único en `core/permissions.py`, sembrado en BD por migración y verificado por test.
- **Auth**: JWT HS256 con `sub = users.id`. `local` (emite TranIA) o `supabase` (verifica JWT de Supabase). Ver ADR 0002.
- **Sin IA generativa**: TranIA es 100 % algorítmica y determinista. No hay servidor de inferencia (Ollama/vLLM), GPU, chat con LLM ni cuotas de tokens. Las explicaciones al socio son las *decisiones razonadas* que devuelven los motores de `engines/` (módulo `explain`, ver `docs/INTELLIGENCE.md`).
- **Despliegue objetivo**: un servidor de 4 GB de RAM (API con 2 workers de Uvicorn + PostgreSQL ajustado + proxy). Ver `infra/` y `docs/TRANIA_PRODUCTION_READINESS_REPORT.md`.
