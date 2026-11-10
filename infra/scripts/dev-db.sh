#!/usr/bin/env bash
# PostgreSQL de desarrollo SIN Docker/sudo. Datos fuera del repo (el repo puede estar en exFAT).
# Uso: dev-db.sh init | start | stop | status
set -euo pipefail
PG_BIN="${PG_BIN:-$HOME/.local/bin}"
PGDATA="${TRANIA_PGDATA:-$HOME/.local/share/trania/pg}"
PORT="${TRANIA_PGPORT:-5433}"
case "${1:-}" in
  init)
    [ -d "$PGDATA" ] && { echo "ya existe $PGDATA"; exit 0; }
    mkdir -p "$(dirname "$PGDATA")"
    pw=$(mktemp); echo "${TRANIA_DB_PASSWORD:-trania_dev_pw}" > "$pw"
    "$PG_BIN/initdb" -D "$PGDATA" -U trania --auth=scram-sha-256 --pwfile="$pw" -E UTF8 >/dev/null
    rm -f "$pw"; "$0" start
    for db in trania trania_test; do PGPASSWORD="${TRANIA_DB_PASSWORD:-trania_dev_pw}" "$PG_BIN/createdb" -h 127.0.0.1 -p "$PORT" -U trania "$db"; done ;;
  start) "$PG_BIN/pg_ctl" -D "$PGDATA" -l "$PGDATA/../pg.log" -o "-p $PORT -k /tmp -c listen_addresses=127.0.0.1" start ;;
  stop) "$PG_BIN/pg_ctl" -D "$PGDATA" stop ;;
  status) "$PG_BIN/pg_ctl" -D "$PGDATA" status ;;
  *) echo "uso: $0 init|start|stop|status"; exit 1 ;;
esac
