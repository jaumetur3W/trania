#!/usr/bin/env bash
# ==============================================================================
# Despliegue local de TranIA con base de datos y creación siempre del superusuario
# ==============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SUPERADMIN_EMAIL="${TRANIA_SUPERADMIN_EMAIL:-admin@trania.local}"
SUPERADMIN_PASSWORD="${TRANIA_SUPERADMIN_PASSWORD:-I0RUMxv1d9updye5aztUOXX933Rnmux6}"

echo "=========================================================="
echo "       🚀 Despliegue Local de TranIA - Entorno Completo   "
echo "=========================================================="
echo "Directorio raíz: $ROOT_DIR"

# 1. Entorno Virtual Python
echo -e "\n[1/6] Verificando entorno virtual de Python..."
VENV_DIR="$ROOT_DIR/.venv"
if [ ! -d "$VENV_DIR" ]; then
    echo "Creando entorno virtual en $VENV_DIR..."
    python3 -m venv "$VENV_DIR"
fi

# Detectar ejecutables en venv (Linux/macOS vs Windows/Git Bash)
if [ -f "$VENV_DIR/bin/python" ]; then
    PYTHON="$VENV_DIR/bin/python"
    ALEMBIC="$VENV_DIR/bin/alembic"
else
    PYTHON="$VENV_DIR/Scripts/python.exe"
    ALEMBIC="$VENV_DIR/Scripts/alembic.exe"
fi

"$PYTHON" -m pip install -q -e "$ROOT_DIR/engines" -e "$ROOT_DIR/backend[dev]"

# 2. Base de Datos PostgreSQL
echo -e "\n[2/6] Verificando base de datos PostgreSQL..."
DETECTED_PORT=$("$PYTHON" - << 'EOF'
import psycopg
import sys

for port in [5432, 5433]:
    for user, pw in [('trania', 'trania_dev_pw'), ('postgres', 'postgres'), ('postgres', 'admin'), ('postgres', '')]:
        try:
            c = psycopg.connect(f'host=127.0.0.1 port={port} user={user} password={pw} dbname=postgres', connect_timeout=2)
            c.autocommit = True
            with c.cursor() as cur:
                # Asegurar rol trania
                cur.execute("SELECT 1 FROM pg_roles WHERE rolname='trania'")
                if not cur.fetchone():
                    cur.execute("CREATE ROLE trania WITH LOGIN PASSWORD 'trania_dev_pw' SUPERUSER CREATEDB;")
                # Asegurar bd trania
                cur.execute("SELECT 1 FROM pg_database WHERE datname='trania'")
                if not cur.fetchone():
                    cur.execute("CREATE DATABASE trania OWNER trania;")
                # Asegurar bd trania_test_p5
                cur.execute("SELECT 1 FROM pg_database WHERE datname='trania_test_p5'")
                if not cur.fetchone():
                    cur.execute("CREATE DATABASE trania_test_p5 OWNER trania;")
            c.close()
            print(port)
            sys.exit(0)
        except Exception:
            continue
print("5432")
EOF
)

# Si no hubo conexión y docker está disponible, intentar docker compose
if ! "$PYTHON" -c "import psycopg; psycopg.connect('postgresql://trania:trania_dev_pw@127.0.0.1:${DETECTED_PORT}/trania', connect_timeout=1)" 2>/dev/null; then
    if command -v docker >/dev/null 2>&1; then
        echo "Iniciando contenedor PostgreSQL mediante Docker Compose..."
        docker compose -f "$ROOT_DIR/infra/docker-compose.yml" up -d
        sleep 3
        DETECTED_PORT=5433
    fi
fi

echo "PostgreSQL verificado en puerto $DETECTED_PORT."

# 3. Configuración backend/.env
echo -e "\n[3/6] Configurando variables de entorno (backend/.env)..."
BACKEND_ENV="$ROOT_DIR/backend/.env"
DATABASE_URL="postgresql+psycopg://trania:trania_dev_pw@127.0.0.1:${DETECTED_PORT}/trania"

if [ ! -f "$BACKEND_ENV" ]; then
    cat << EOF > "$BACKEND_ENV"
TRANIA_ENV=development
TRANIA_DATABASE_URL=$DATABASE_URL
TRANIA_AUTH_PROVIDER=local
TRANIA_JWT_SECRET=supersecretlocalkeysupersecretlocalkey123456789
TRANIA_JWT_AUDIENCE=trania
TRANIA_ACCESS_TOKEN_MINUTES=60
TRANIA_CORS_ORIGINS=["http://localhost:5173","http://127.0.0.1:5173"]
TRANIA_PAYMENT_PROVIDER=dev
TRANIA_APP_BASE_URL=http://localhost:5173
EOF
else
    # Asegurar que apunta al puerto activo
    if grep -q "^TRANIA_DATABASE_URL=" "$BACKEND_ENV"; then
        sed -i.bak "s|^TRANIA_DATABASE_URL=.*|TRANIA_DATABASE_URL=$DATABASE_URL|" "$BACKEND_ENV" && rm -f "$BACKEND_ENV.bak"
    fi
fi

# 4. Migraciones y Ejercicios
echo -e "\n[4/6] Ejecutando migraciones Alembic y sembrando ejercicios..."
cd "$ROOT_DIR/backend"
"$ALEMBIC" upgrade head
"$PYTHON" -m app.cli seed-exercises

# 5. Crear SIEMPRE el Superusuario
echo -e "\n[5/6] Creando / asegurando cuenta de Superusuario..."
"$PYTHON" -m app.cli ensure-superadmin \
    --email "$SUPERADMIN_EMAIL" \
    --first-name "Super" \
    --last-name "Admin" \
    --password "$SUPERADMIN_PASSWORD"

echo "✔ Superusuario garantizado: $SUPERADMIN_EMAIL"

# 6. Frontend y Lanzamiento
echo -e "\n[6/6] Preparando frontend web..."
cd "$ROOT_DIR/web"
if [ ! -d "node_modules" ]; then
    npm install
fi

mkdir -p "$ROOT_DIR/.run"

echo ""
echo "=========================================================="
echo "         🎉 TranIA Desplegado y Listo para Usar           "
echo "=========================================================="
echo ""
echo "  💻 Frontend Web:       http://localhost:5173"
echo "  🔌 Backend API Docs:   http://127.0.0.1:8000/docs"
echo "  🗄️ Base de datos:      $DATABASE_URL"
echo ""
echo "  🔑 Credenciales de Acceso Superadministrador:"
echo "     Usuario / Email:    $SUPERADMIN_EMAIL"
echo "     Contraseña:         $SUPERADMIN_PASSWORD"
echo "=========================================================="
echo ""

if [ "${1:-}" = "--no-launch" ]; then
    echo "Modo --no-launch. Servicios listos pero no arrancados."
    exit 0
fi

echo "Iniciando servidores en segundo plano..."
cd "$ROOT_DIR/backend"
"$PYTHON" -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload > "$ROOT_DIR/.run/api.log" 2>&1 &
echo $! > "$ROOT_DIR/.run/api.pid"
echo "✔ Servidor Backend iniciado (PID: $(cat "$ROOT_DIR/.run/api.pid"))"

cd "$ROOT_DIR/web"
npm run dev
