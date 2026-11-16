#!/usr/bin/env bash
# API de producción para un servidor de 4 GB de RAM: Uvicorn con MÁXIMO 2 workers (TranIA es 100% algorítmica:
# no hay servidor de inferencia ni GPU). Detrás de un reverse proxy (Nginx/Caddy) que termina TLS.
# Variables: TRANIA_VENV (por defecto $HOME/.venvs/trania), TRANIA_BIND (127.0.0.1), TRANIA_PORT (8000),
#            TRANIA_WORKERS (2; se limita a 2 para respetar el presupuesto de RAM).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
VENV="${TRANIA_VENV:-$HOME/.venvs/trania}"
WORKERS="${TRANIA_WORKERS:-2}"
if [ "$WORKERS" -gt 2 ]; then echo "Aviso: TRANIA_WORKERS=$WORKERS excede el máximo de 2 para 4 GB; se usarán 2." >&2; WORKERS=2; fi
cd "$ROOT/backend"
exec "$VENV/bin/uvicorn" app.main:app \
  --host "${TRANIA_BIND:-127.0.0.1}" --port "${TRANIA_PORT:-8000}" \
  --workers "$WORKERS" --limit-concurrency 200 --timeout-keep-alive 15 --no-server-header
