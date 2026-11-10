#!/usr/bin/env bash
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
for n in api web; do [ -f "$ROOT/.run/$n.pid" ] && kill "$(cat "$ROOT/.run/$n.pid")" 2>/dev/null; rm -f "$ROOT/.run/$n.pid"; done
echo parado
