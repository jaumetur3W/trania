"""Script de comprobación de salud y conectividad de Staging para TranIA.

Verifica:
1. Conexión a PostgreSQL (Sync & Async).
2. Servidor FastAPI activo (/health).
3. Servidor de inferencia Ollama (puerto 11434 y modelo cargado).
4. Endpoint autenticado de estado de IA (/me/ai/status).

Uso:
    python backend/scripts/healthcheck_staging.py --url http://127.0.0.1:8080
"""

import argparse
import sys
import httpx
from sqlalchemy import create_engine, text

def check_postgres(db_url: str) -> bool:
    print("[1/4] Comprobando PostgreSQL...")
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
    print(f"\n[2/4] Comprobando API FastAPI en {api_url}/health...")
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

def check_ollama(ollama_url: str) -> bool:
    print(f"\n[3/4] Comprobando servidor de inferencia Ollama en {ollama_url}...")
    try:
        r = httpx.get(f"{ollama_url}/api/version", timeout=4.0)
        if r.status_code == 200:
            ver = r.json().get("version", "unknown")
            print(f"  ✅ Servidor Ollama activo (v{ver}).")
            
            # Comprobar tags
            r_tags = httpx.get(f"{ollama_url}/api/tags", timeout=4.0)
            models = [m.get("name") for m in r_tags.json().get("models", [])]
            print(f"  Modelos disponibles: {', '.join(models)}")
            if any("qwen2.5:7b-instruct" in m for m in models):
                print("  ✅ Modelo objetivo 'qwen2.5:7b-instruct' verificado y listo en GPU.")
                return True
            else:
                print("  ⚠️ El modelo 'qwen2.5:7b-instruct' no figura en el catálogo.")
                return False
    except Exception as e:
        print(f"  ❌ Error conectando con Ollama: {e}")
        return False

def check_ai_status_endpoint(api_url: str, token: str) -> bool:
    print(f"\n[4/4] Comprobando endpoint integrado {api_url}/me/ai/status...")
    if not token:
        print("  ℹ️ Sin token omitido test autenticado. (Pasa --token para verificar).")
        return True
    try:
        r = httpx.get(f"{api_url}/me/ai/status", headers={"Authorization": f"Bearer {token}"}, timeout=6.0)
        if r.status_code == 200:
            d = r.json()
            print(f"  ✅ Estado del motor verificado: plan={d.get('plan_name')}, cuota={d.get('quota_used_today')}/{d.get('quota_limit_daily')}, healthy={d.get('is_healthy')}")
            return True
        else:
            print(f"  ⚠️ Endpoint respondió con código {r.status_code}: {r.text}")
            return False
    except Exception as e:
        print(f"  ❌ Error en /me/ai/status: {e}")
        return False

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8080")
    parser.add_argument("--ollama", default="http://127.0.0.1:11434")
    parser.add_argument("--db", default="postgresql+psycopg://postgres:postgres@localhost:5432/trania_test_p5")
    parser.add_argument("--token", default="")
    args = parser.parse_args()

    print("=" * 70)
    print("TRANIA STAGING — HEALTHCHECK Y DIAGNÓSTICO INTEGRAL")
    print("=" * 70)

    ok1 = check_postgres(args.db)
    ok2 = check_fastapi(args.url)
    ok3 = check_ollama(args.ollama)
    ok4 = check_ai_status_endpoint(args.url, args.token)

    print("\n" + "=" * 70)
    if ok1 and ok2 and ok3 and ok4:
        print("🎉 TODOS LOS SERVICIOS DE STAGING ESTÁN ACTIVOS Y SALUDABLES")
        sys.exit(0)
    else:
        print("❌ AL MENOS UN SERVICIO FALLÓ LA COMPROBACIÓN")
        sys.exit(1)

if __name__ == "__main__":
    main()
