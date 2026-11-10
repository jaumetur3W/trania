# ADR 0003 – Entorno de desarrollo
El repo reside en exFAT (sin symlinks) y la máquina no tiene acceso a Docker ni sudo. Decisiones: venv Python en `~/.venvs/trania` (uv); PostgreSQL de usuario en `~/.local/share/trania/pg` puerto 5433; `bin-links=false` en npm. `docker-compose.yml` se aporta sin verificar.
