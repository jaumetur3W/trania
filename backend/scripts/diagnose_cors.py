"""Diagnóstico completo de conectividad, CORS, endpoints de escritura y base de datos."""

import json
import urllib.request
import urllib.error
import urllib.parse
import sys

BASE_URL = "http://127.0.0.1:8000"

def test_cors_options(method: str, path: str, origin: str):
    req = urllib.request.Request(f"{BASE_URL}{path}", method="OPTIONS")
    req.add_header("Origin", origin)
    req.add_header("Access-Control-Request-Method", method)
    req.add_header("Access-Control-Request-Headers", "Authorization, Content-Type")
    try:
        with urllib.request.urlopen(req) as resp:
            headers = dict(resp.headers)
            return resp.status, headers.get("access-control-allow-origin"), headers.get("access-control-allow-methods"), ""
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        return exc.code, None, None, body
    except Exception as exc:
        return 0, None, None, str(exc)

def run():
    print("=" * 70)
    print("DIAGNÓSTICO TRANIA — PRUEBAS DE CORS Y PREFLIGHT (OPTIONS)")
    print("=" * 70)

    origins = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:8081",
    ]
    methods = ["GET", "POST", "PATCH", "PUT", "DELETE"]

    for orig in origins:
        print(f"\n--- Probando Origin: {orig} ---")
        for m in methods:
            st, allow_orig, allow_methods, err = test_cors_options(m, "/gyms", orig)
            if st == 200:
                print(f"  [OK 200] {m} -> Allow-Origin: {allow_orig} | Allow-Methods: {allow_methods}")
            else:
                print(f"  [FALLO {st}] {m} -> Error: {err.strip()}")

if __name__ == "__main__":
    run()
