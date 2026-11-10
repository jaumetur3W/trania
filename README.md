# TranIA

Plataforma integral multi-tenant para la gestión inteligente de centros deportivos y gimnasios con motor algorítmico de entrenamiento, progresión y adaptación física.

---

## 🌟 Visión general

**TranIA** combina la gestión administrativa, de socios, tarifas, accesos y cobros de un gimnasio con una capa de inteligencia deportiva que:
- Diseña rutinas adaptadas a los objetivos, nivel, disponibilidad y limitaciones articulares/físicas del usuario.
- Realiza seguimiento sesión a sesión con doble progresión (cargas y repeticiones explicadas).
- Evalúa el estado de adaptación, recuperación diaria y antropometría del atleta.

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
- **`web/`**: Panel de administración y vista de socio responsive en React 18 + Vite + TypeScript.
- **`mobile/`**: Aplicación móvil para socios en Expo / React Native.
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
