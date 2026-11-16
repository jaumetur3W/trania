# TRANIA — INFORME DE PREPARACIÓN PARA PRODUCCIÓN (100 % ALGORÍTMICO)

**Documento:** TRANIA_PRODUCTION_READINESS_REPORT.md
**Fecha:** 16 de noviembre de 2026
**Revisión de base de datos:** Alembic `0017` (`drop_ai_llm_tables`)
**Sustituye a:** el informe del 10-nov-2026, centrado en benchmarks del Coach IA (Qwen 2.5 7B sobre RTX 4060). Ese contenido ya no aplica y puede consultarse en el historial de git.

---

## 1. Resumen ejecutivo

TranIA ya no incluye ningún componente de IA generativa. El Coach IA basado en LLM (chat, explicación de rutina y análisis de estancamiento por modelo) se eliminó por completo: módulo backend, tablas, cuotas de tokens, pantallas web/móvil y servidor de inferencia. Toda la inteligencia deportiva la calculan los motores deterministas de `engines/`, y la explicación al socio son las **decisiones razonadas** que esos motores ya generan.

Consecuencias para producción:

- **No se necesita GPU** (ni RTX 4060 ni L4) ni servidor Ollama/vLLM. El modelo de 4,7 GB y su VRAM desaparecen del presupuesto.
- **El stack completo cabe en un servidor de 4 GB de RAM**: API (2 workers de Uvicorn) + PostgreSQL ajustado + proxy.
- **Sin coste variable por consulta** y sin envío de datos de salud a terceros: la explicación es reproducible (mismos datos → misma explicación).
- **Límite funcional asumido**: ya no hay conversación en lenguaje libre. El sistema explica las decisiones que calcula, no responde preguntas arbitrarias.

## 2. Qué se eliminó y qué lo sustituye

| Antes (LLM) | Ahora (determinista) |
|---|---|
| `POST /me/ai/chat` | — (sin sustituto; ver límite funcional) |
| `POST /me/ai/explain-routine` | `GET /me/explain/routine` → `rationale` del generador de rutinas |
| `POST /me/ai/analyze-plateau` | `GET /me/explain/exercises/{id}` → motor de progresión, 1RM Epley, `reasons` y `confidence` |
| `GET /me/ai/status`, cuotas por usuario/gimnasio | — (no hay consumo que limitar) |
| Flag de plan `coach` | Flag `explainability` (Pro y Elite), junto a `intelligence` y `wellness` |
| Tablas `ai_conversations`, `ai_messages`, `ai_usage_logs` | Eliminadas en la migración `0017` (el downgrade las recrea vacías) |
| Variables `TRANIA_AI_*` | Eliminadas (`extra="ignore"`: un `.env` antiguo con esas claves no rompe el arranque) |

Los endpoints que ya devolvían motivos se mantienen: `/me/recommendations` y `finish` (`reasons`, `confidence`), `/me/adaptation`, `PUT /me/recovery` (`factors`) y `/me/autoregulation`. El RGPD (exportación y supresión de socio) deja de tratar conversaciones de IA porque ya no existen.

## 3. Mediciones realizadas (16-nov-2026)

Entorno de medición: equipo de desarrollo de 4 núcleos, PostgreSQL 14 local con configuración por defecto, generador de carga en la misma máquina, BD con catálogo de ejercicios y **un único gimnasio sin datos** (las consultas son más baratas que en producción real). Son cifras orientativas, no una prueba de carga de producción.

| Medición | Resultado |
|---|---|
| Uvicorn con `--workers 2`, reposo | ~87 MB por worker, ~26 MB proceso maestro |
| Uvicorn con `--workers 2`, tras carga | ~120 MB por worker (≈ 0,29 GB en total con maestro y rastreador) |
| Carga: 50 clientes concurrentes, 20 s, GET autenticados (`/exercises`, `/members`, `/dashboard/summary`) | 129 req/s · p50 374 ms · p95 653 ms · p99 817 ms · 0 errores |

## 4. Presupuesto de memoria para 4 GB

| Componente | Configuración | RAM |
|---|---|---|
| API FastAPI | `infra/scripts/run-prod.sh` (máx. 2 workers, `--limit-concurrency 200`) | ~0,3 GB (medido) |
| PostgreSQL | `infra/postgres/trania-4gb.conf` (`shared_buffers=512MB`, `effective_cache_size=1536MB`, `work_mem=8MB`, `max_connections=50`) | ~1,2 GB (presupuesto; no medido con esta configuración) |
| Pool por worker | `TRANIA_DB_POOL_SIZE=5` + `TRANIA_DB_MAX_OVERFLOW=5` → máx. 20 conexiones | incluido |
| SO, proxy TLS, caché de disco | Nginx/Caddy | ≥ 2 GB libres |

**Riesgo conocido:** el hash de contraseñas usa Argon2 con los valores por defecto (64 MiB por verificación). Una ráfaga de logins simultáneos consume memoria proporcional (p. ej. 10 logins a la vez ≈ 640 MB). El limitador de intentos de login existente lo acota, pero conviene vigilarlo en el piloto.

## 5. Capacidad estimada (ESTIMACIÓN, no medida)

Supuestos: 2 vCPU (aprox. la mitad del rendimiento medido en 4 núcleos → ~60 req/s sostenidos), un socio activo genera ~1 petición cada 10–15 s, y las consultas con datos reales son más costosas que las medidas.

- **Usuarios concurrentes activos:** planificar **300–500** en 4 GB (el cálculo teórico por throughput da 600–900; se aplica margen por datos reales y ráfagas de login).
- Equivale a unos **2.000–5.000 socios registrados** repartidos en varios gimnasios, según la franja horaria de uso.
- Para escalar más: subir a 8 GB / 4 vCPU y pasar a 4 workers, o separar PostgreSQL. Antes del lanzamiento comercial se debe repetir una prueba de carga en staging con datos reales y la configuración de PostgreSQL de este informe.

Comparativa: con el Coach IA, la capacidad del piloto estaba limitada a 50 socios y 2 consultas simultáneas por la GPU (informe anterior). Ese cuello de botella ya no existe.

## 6. Verificaciones

| Componente / Prueba | Método | Estado |
|---|---|---|
| Tests de motores deterministas | `pytest` en `engines/` | `[VERIFICADO MEDIANTE TEST]` 473 pasan |
| Suite del backend (incluye permisos contra BD, RGPD, planes, tracking, wellness) | `pytest` en `backend/` | `[VERIFICADO MEDIANTE TEST]` 217 pasan (incluye `test_explain.py`; ya no existe `test_ai.py`) |
| Nuevos tests de explicabilidad (`tests/test_explain.py`) | `pytest` | `[VERIFICADO MEDIANTE TEST]` explicación de rutina, análisis de ejercicio, bloqueo por plan Free (403), endpoints `/me/ai/*` ya inexistentes (404) |
| Migración `0017` | `alembic upgrade head` → `downgrade -1` → `upgrade head` sobre BD limpia | `[VERIFICADO MEDIANTE EJECUCIÓN]` |
| Memoria y throughput con 2 workers | Sección 3 | `[VERIFICADO MEDIANTE EJECUCIÓN]` (entorno de desarrollo) |
| Tests web (Vitest) | `npm test` | `[VERIFICADO MEDIANTE TEST]` 50 pasan |
| Tests móvil (Jest) y `tsc --noEmit` | `npm test` | `[VERIFICADO MEDIANTE TEST]` 53 pasan; `tsc` sin errores |
| `docker-compose.yml` | `docker compose config -q` (solo sintaxis) | `[SINTAXIS VÁLIDA, NO EJECUTADO]` |
| Configuración PostgreSQL 4 GB bajo carga real | — | `[PENDIENTE]` |
| Prueba de carga con datos reales en staging | — | `[PENDIENTE]` |

## 7. Hallazgos previos que no se han tocado

- **`npm run build` de `web/` ya falla en `HEAD`** (antes de este cambio) con 20 errores de TypeScript ajenos al Coach (`Tone "accent"`, `busy` en `Button`, `icon "shield"`, tipos `never` en `GymSubscription`/`Users`). Esta tarea no añade ni corrige ninguno; Vitest sí pasa.
- `alembic check` detecta 4 índices que el modelo declara y la BD no tiene (`ix_employees_user_id`, `ix_members_user_id`, `ix_gym_plan_histories_gym_id`, `ix_gym_saas_invoices_gym_id`). No guardan relación con la IA.

## 8. Condiciones operativas para el piloto

1. Servidor de 4 GB de RAM / 2 vCPU, sin GPU. Arrancar la API con `infra/scripts/run-prod.sh` y PostgreSQL con `infra/postgres/trania-4gb.conf`.
2. Reverse proxy con TLS delante de la API; no exponer PostgreSQL.
3. Vigilar RAM y logins simultáneos durante las primeras semanas y repetir la prueba de carga con datos reales antes de crecer.
4. Retirar de cualquier servidor existente el servicio Ollama/vLLM y los modelos descargados si ya no se usan.

---
*Fin del informe.*
