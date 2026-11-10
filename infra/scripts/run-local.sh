#!/usr/bin/env bash
# Despliegue local: BD + migraciones + API (8000) + web (5173). Logs y PIDs en .run/
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
VENV="${TRANIA_VENV:-$HOME/.venvs/trania}"
mkdir -p "$ROOT/.run"
"$ROOT/infra/scripts/dev-db.sh" status >/dev/null 2>&1 || "$ROOT/infra/scripts/dev-db.sh" start
cd "$ROOT/backend" && "$VENV/bin/alembic" upgrade head && "$VENV/bin/python" -m app.cli seed-exercises
setsid nohup "$VENV/bin/uvicorn" app.main:app --host 127.0.0.1 --port 8000 > "$ROOT/.run/api.log" 2>&1 < /dev/null & echo $! > "$ROOT/.run/api.pid"
cd "$ROOT/web" && setsid nohup npm run dev -- --host 127.0.0.1 > "$ROOT/.run/web.log" 2>&1 < /dev/null & echo $! > "$ROOT/.run/web.pid"
echo "API: http://127.0.0.1:8000/docs   Web: http://127.0.0.1:5173"
