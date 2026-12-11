# TranIA

Plataforma integral multi-tenant para la gestión inteligente de centros deportivos y gimnasios con motor algorítmico de entrenamiento, progresión y adaptación física. **100 % algorítmica y determinista: sin LLM, sin GPU y sin APIs de IA externas.**

---

## 🌟 Visión general

**TranIA** combina la gestión administrativa, de socios, tarifas, accesos y cobros de un gimnasio con una capa de inteligencia deportiva que:
- Diseña rutinas adaptadas a los objetivos, nivel, disponibilidad y limitaciones articulares/físicas del usuario.
- Realiza seguimiento sesión a sesión con doble progresión (cargas y repeticiones explicadas).
- Evalúa el estado de adaptación, recuperación diaria y antropometría del atleta.
- **Explica cada decisión** (por qué ese volumen, por qué se sube o baja una carga, por qué se adapta la sesión de hoy según el readiness score, alertas de estancamiento con 1RM Epley) con las *decisiones razonadas* que calculan los motores de `engines/`. Es reproducible: mismos datos, misma explicación, sin consumo extra de RAM ni costes de inferencia.

---

## 🏗️ Arquitectura

TranIA está diseñado como un **monolito modular** multi-tenant:

```
mobile (Expo / React Native) ─┐
                              ├─ HTTPS/JSON ──> backend/app (FastAPI) ──> PostgreSQL
web (React / Vite) ───────────┘                    ├ core/      (config, seguridad, permisos, tenancy)
                                                   ├ models/    (SQLAlchemy 2.0)
                                                   └ modules/   (auth, gyms, members, scheduling, tracking…)
engines/ (Puro Python, sin web ni BD) ─────────────┘
```

### Componentes:
- **`backend/`**: API REST en FastAPI (Python 3.12+), PostgreSQL, SQLAlchemy 2.0, migraciones Alembic y RBAC granular multi-tenant (`gym_id`).
- **`engines/`**: Motores deterministas y puros en Python (`trania_engines`):
  - Catálogo de ejercicios y generador de rutinas (`routine.py`).
  - Motor de progresión y fatiga (`progression.py`).
  - Analítica corporal, readiness y adaptación (`analytics.py`).
  - Autorregulación diaria de la sesión (`autoregulation.py`) y periodización (`periodization.py`).
- **`web/`**: React 18 + Vite + TypeScript, compilado en dos aplicaciones: **app de clientes y trabajadores** (PWA, lista para App Store/Play vía Capacitor) y **panel de administración** (PWA). Ver [`docs/APPS.md`](docs/APPS.md).
- **`desktop/`**: Electron que empaqueta el panel de administración como `.exe` (Windows), AppImage y dmg.
- **`mobile/`**: Aplicación móvil para socios en Expo / React Native.
- **Explicabilidad (`backend/app/modules/explain`)**: `GET /me/explain/routine` (decisiones razonadas de la rutina activa) y `GET /me/explain/exercises/{id}` (progreso/estancamiento con 1RM Epley). Las recomendaciones (`/me/recommendations`), la adaptación (`/me/adaptation`) y la autorregulación (`/me/autoregulation`) devuelven también sus `reasons`. Incluidas en los planes Pro y Elite (flag `explainability`).
- **Smart Workout Pack**: Smart Swap por material operativo, modo entrenamiento en vivo, mapa de calor de volumen efectivo, entrenamiento libre, importación/exportación Hevy·Strong y resumen compartible. Ver [`docs/WORKOUT_PACK.md`](docs/WORKOUT_PACK.md).
- **Entrenar sin gimnasio**: cualquier persona puede registrarse y usar TranIA por su cuenta, sin gimnasio ni membresía, en su propio espacio privado. Ver [`docs/PERSONAL_MODE.md`](docs/PERSONAL_MODE.md).
- **`design/`**: Tokens de diseño multiplataforma compartidos entre web y móvil.
- **`docs/`**: Documentación técnica detallada de arquitectura, base de datos, pagos, inteligencia, seguridad y roadmap.

---

## 🚀 Inicio Rápido

### ⚡ Despliegue Automatizado en 1 Paso
Puedes poner en marcha todo el entorno local (base de datos, migraciones, catálogo y superusuario garantizado) con un solo comando:

**En Windows:**
```cmd
.\docs\deploy-local.bat
```
*(o en PowerShell con: `powershell -ExecutionPolicy Bypass -File .\docs\deploy-local.ps1`)*

**En Linux / macOS / WSL / Git Bash:**
```bash
./docs/deploy-local.sh
```
*(Ver detalles completos en [`docs/DEPLOY_LOCAL.md`](docs/DEPLOY_LOCAL.md))*.

---

### Despliegue Manual Paso a Paso

#### Requisitos previos:
- **Python**: 3.12+
- **Node.js**: 20+ y `npm`
- **PostgreSQL**: 16+

### 1. Backend y Motores
```bash
# Crear entorno virtual e instalar dependencias
python -m venv .venv
# En Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# En Linux / macOS / WSL:
source .venv/bin/activate

# Instalar motores y backend en modo desarrollo
pip install -e ./engines -e ./backend[dev]

# Configurar variables de entorno
cp backend/.env.example backend/.env
# Ajustar TRANIA_DATABASE_URL y TRANIA_JWT_SECRET en backend/.env

# Ejecutar migraciones y sembrar ejercicios
cd backend
alembic upgrade head
python -m app.cli seed-exercises

# Iniciar servidor de desarrollo
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Frontend Web
```bash
cd web
npm install
npm run dev
# Acceso en http://localhost:5173
```

### 3. App Móvil
```bash
cd mobile
npm install
npm start
```

---

## 🧪 Tests y Calidad

- **Motores**: `pytest engines/tests`
- **Backend**: `pytest backend/tests`
- **Web**: `npm test --prefix web`
- **Móvil**: `npm test --prefix mobile`
- **Linting**: `ruff check backend engines`

---

## 🗺️ Estado del Roadmap

- [x] **Fase 1**: Fundación multi-tenant, roles y permisos, base de datos y migraciones iniciales.
- [x] **Fase 2**: Gestión integral (socios, entrenadores, tarifas, suscripciones, cobros, instalaciones, clases y QR).
- [x] **Fase 3**: Inteligencia deportiva (catálogo de ejercicios, perfil deportivo y generador de rutinas explicadas).
- [x] **Fase 4**: Seguimiento de entrenamientos (registro de series, marcas personales, temporizador y motor de progresión).
- [x] **Fase 5**: Antropometría, recuperación (readiness) y adaptación al entrenamiento.
- [ ] **Fase 6**: Modelo comercial SaaS, planes FREE / PRO / ELITE para gimnasios y cuotas de uso.

---

## 📄 Licencia

Propiedad de TranIA. Todos los derechos reservados.

### Créditos

Exercise data by [RepDB](https://repdb.co) (repdb.co): ilustraciones y textos en español de la biblioteca de ejercicios.

Esos recursos **no van en git** (la licencia gratuita de RepDB no permite republicar el dataset). Se generan con
`python backend/scripts/fetch_repdb.py` en `backend/app/static/exercises/` (CI y despliegue lo ejecutan solos); después
`python -m app.cli seed-exercises` los enlaza al catálogo. Cuando el repo sea privado se podrán versionar. Mapa slug → RepDB: `engines/trania_engines/data/repdb_map.json`.

---

## 🖥️ Requisitos de servidor (producción)

Al no existir inferencia de modelos, **un servidor de 4 GB de RAM** (2 vCPU) basta para API + PostgreSQL + proxy. No se necesita GPU.

| Componente | Configuración | RAM aprox. |
|---|---|---|
| API FastAPI | `infra/scripts/run-prod.sh` (Uvicorn, **máx. 2 workers**) | ~0,3 GB medido (≈120 MB por worker bajo carga) |
| PostgreSQL | `infra/postgres/trania-4gb.conf` (`shared_buffers=512MB`, `max_connections=50`) | ~1,2 GB presupuestado |
| SO + proxy + caché de disco | Nginx/Caddy con TLS | resto |

Pool de conexiones por worker configurable (`TRANIA_DB_POOL_SIZE=5`, `TRANIA_DB_MAX_OVERFLOW=5`). Detalle de mediciones y capacidad estimada en [`docs/TRANIA_PRODUCTION_READINESS_REPORT.md`](docs/TRANIA_PRODUCTION_READINESS_REPORT.md).
