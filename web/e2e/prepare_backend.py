"""Prepara la BD de e2e (la recrea desde cero), aplica migraciones y carga los datos de desarrollo.

Uso: python e2e/prepare_backend.py   (con TRANIA_DATABASE_URL apuntando a la BD de e2e)
Solo toca la BD indicada; se niega a ejecutarse si el nombre no contiene «e2e».
"""
import os
import subprocess
import sys
from pathlib import Path

import psycopg
from sqlalchemy.engine import make_url

BACKEND = Path(__file__).resolve().parents[2] / "backend"
url = make_url(os.environ["TRANIA_DATABASE_URL"])
if "e2e" not in (url.database or ""):
    sys.exit(f"Por seguridad solo se prepara una BD con 'e2e' en el nombre (recibida: {url.database})")

with psycopg.connect(host=url.host, port=url.port, user=url.username, password=url.password,
                     dbname="postgres", autocommit=True) as c:
    c.execute(f'DROP DATABASE IF EXISTS "{url.database}" WITH (FORCE)')
    c.execute(f'CREATE DATABASE "{url.database}"')

env = {**os.environ, "TRANIA_ENV": "development"}
subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=BACKEND, env=env, check=True)
subprocess.run([sys.executable, "-m", "app.cli", "reset-dev-data", "--yes"], cwd=BACKEND, env=env, check=True)
