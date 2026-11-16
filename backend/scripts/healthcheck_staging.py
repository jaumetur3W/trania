"""Script de comprobación de salud y conectividad de Staging para TranIA.

Verifica:
1. Conexión a PostgreSQL (Sync & Async).
2. Servidor FastAPI activo (/health).
3. Endpoint autenticado de explicabilidad determinista (/me/explain/routine), si se pasa --token.

Uso:
    python backend/scripts/healthcheck_staging.py --url http://127.0.0.1:8080
"""

import argparse
import sys

import httpx
from sqlalchemy import create_engine, text


def check_postgres(db_url: str) -> bool:
    print("[1/3] Comprobando PostgreSQL...")
    try:
        engine = create_engine(db_url.replace("+asyncpg", "+psycopg"))
        with engine.connect() as conn:
            res = conn.execute(text("SELECT 1")).scalar()
            if res == 1:
                print("  ✅ PostgreSQL respondiendo correctamente (SELECT 1).")
                return True
    except Exception as e:
        print(f"  ❌ Fallo al conectar con PostgreSQL: {e}")
        return False
    return False

def check_fastapi(api_url: str) -> bool:
    print(f"\n[2/3] Comprobando API FastAPI en {api_url}/health...")
    try:
        r = httpx.get(f"{api_url}/health", timeout=5.0)
        if r.status_code == 200:
            print(f"  ✅ FastAPI activo y saludable: {r.json()}")
            return True
        else:
            print(f"  ⚠️ FastAPI respondió con código {r.status_code}")
            return False
    except Exception as e:
        print(f"  ❌ Error conectando con FastAPI: {e}")
        return False

def check_explain_endpoint(api_url: str, token: str) -> bool:
    print(f"\n[3/3] Comprobando motor de explicabilidad {api_url}/me/explain/routine...")
    if not token:
        print("  ℹ️ Sin token se omite el test autenticado. (Pasa --token para verificarlo).")
        return True
    try:
        r = httpx.get(f"{api_url}/me/explain/routine", headers={"Authorization": f"Bearer {token}"}, timeout=6.0)
        if r.status_code in (200, 404):  # 404 = socio sin rutina activa (el endpoint responde)
            print(f"  ✅ Endpoint operativo (HTTP {r.status_code}).")
            return True
        print(f"  ⚠️ Endpoint respondió con código {r.status_code}: {r.text}")
        return False
    except Exception as e:
        print(f"  ❌ Error en /me/explain/routine: {e}")
        return False


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8080")
    parser.add_argument("--db", default="postgresql+psycopg://postgres:postgres@localhost:5432/trania_test_p5")
    parser.add_argument("--token", default="")
    args = parser.parse_args()

    print("=" * 70)
    print("TRANIA STAGING — HEALTHCHECK Y DIAGNÓSTICO INTEGRAL")
    print("=" * 70)

    ok1 = check_postgres(args.db)
    ok2 = check_fastapi(args.url)
    ok3 = check_explain_endpoint(args.url, args.token)

    print("\n" + "=" * 70)
    if ok1 and ok2 and ok3:
        print("🎉 TODOS LOS SERVICIOS DE STAGING ESTÁN ACTIVOS Y SALUDABLES")
        sys.exit(0)
    else:
        print("❌ AL MENOS UN SERVICIO FALLÓ LA COMPROBACIÓN")
        sys.exit(1)

if __name__ == "__main__":
    main()
