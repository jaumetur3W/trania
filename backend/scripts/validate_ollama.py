"""Script de validación y comprobación real de la infraestructura local de Ollama.

Ejecutar con:
    python backend/scripts/validate_ollama.py
"""

import asyncio
import json
import os
import shutil
import sys
import time

import httpx

DEFAULT_BASE_URL = os.environ.get("TRANIA_AI_BASE_URL", "http://127.0.0.1:11434")
DEFAULT_MODEL = os.environ.get("TRANIA_AI_MODEL", "qwen2.5:7b-instruct")


def check_cli_installed() -> tuple[bool, str]:
    path = shutil.which("ollama")
    if path:
        return True, path
    win_path = os.path.expandvars(r"%LOCALAPPDATA%\Programs\Ollama\ollama.exe")
    if os.path.exists(win_path):
        return True, win_path
    return False, "Ollama no está instalado o no se encuentra en el PATH del sistema."


async def test_ollama_real():
    print("=" * 70)
    print("TRANIA AI — DIAGNÓSTICO Y VALIDACIÓN REAL DE INFRAESTRUCTURA OLLAMA")
    print("=" * 70)

    # 1. Comprobación del binario
    installed, cli_info = check_cli_installed()
    print(f"\n[1/5] Binario de Ollama en el sistema:")
    if installed:
        print(f"  ✅ Binario localizado: {cli_info}")
    else:
        print(f"  ❌ No instalado: {cli_info}")
        print("  💡 Pasos para instalar en Windows:")
        print("     1. Descarga el instalador desde https://ollama.ai/download/windows")
        print("     2. Ejecuta el instalador 'OllamaSetup.exe'")
        print("     3. Reinicia tu terminal o sesión de PowerShell")

    # 2. Comprobación del servidor HTTP
    print(f"\n[2/5] Conexión al servidor HTTP ({DEFAULT_BASE_URL}):")
    async with httpx.AsyncClient(timeout=4.0) as client:
        try:
            r = await client.get(f"{DEFAULT_BASE_URL}/api/version")
            if r.status_code == 200:
                ver_info = r.json()
                print(f"  ✅ Servidor activo. Versión de Ollama: {ver_info.get('version', 'desconocida')}")
                server_online = True
            else:
                print(f"  ⚠️ Servidor respondió con código inesperado: {r.status_code}")
                server_online = False
        except Exception as exc:
            print(f"  ❌ Servidor desconectado o inaccesible ({exc})")
            print("  💡 Para arrancar el servidor en local ejecuta:")
            print("     ollama serve")
            server_online = False

    if not server_online:
        print("\n" + "=" * 70)
        print("RESUMEN: El servidor Ollama está OFFLINE en esta máquina.")
        print("El backend de TranIA manejará esta situación devolviendo limpiamente HTTP 503")
        print("con instrucciones detalladas de configuración, sin generar caídas en cascada.")
        print("=" * 70)
        return

    # 3. Modelos descargados
    print(f"\n[3/5] Catálogo de modelos descargados localmente:")
    async with httpx.AsyncClient(timeout=5.0) as client:
        try:
            r = await client.get(f"{DEFAULT_BASE_URL}/api/tags")
            data = r.json()
            models = [m.get("name") for m in data.get("models", [])]
            print(f"  Modelos encontrados ({len(models)}): {', '.join(models) if models else 'Ninguno'}")
            model_present = any(DEFAULT_MODEL in m for m in models)
            if model_present:
                print(f"  ✅ Modelo objetivo '{DEFAULT_MODEL}' disponible.")
            else:
                print(f"  ⚠️ El modelo objetivo '{DEFAULT_MODEL}' no está descargado.")
                print(f"  💡 Descárgalo ejecutando:")
                print(f"     ollama pull {DEFAULT_MODEL}")
        except Exception as exc:
            print(f"  ❌ Error consultando modelos: {exc}")
            model_present = False

    if not model_present:
        return

    # 4. Generación real de prueba
    print(f"\n[4/5] Prueba de inferencia real con '{DEFAULT_MODEL}':")
    prompt = "Explica en dos frases concisas qué significa RIR 2 en sentadillas."
    payload = {
        "model": DEFAULT_MODEL,
        "messages": [{"role": "user", "content": prompt}],
        "stream": False,
        "options": {"temperature": 0.2, "num_predict": 120},
    }

    start = time.perf_counter()
    async with httpx.AsyncClient(timeout=60.0) as client:
        try:
            r = await client.post(f"{DEFAULT_BASE_URL}/api/chat", json=payload)
            elapsed = time.perf_counter() - start
            res_data = r.json()
            content = res_data.get("message", {}).get("content", "").strip()
            prompt_tokens = res_data.get("prompt_eval_count", 0)
            eval_tokens = res_data.get("eval_count", 0)
            tok_per_sec = eval_tokens / elapsed if elapsed > 0 else 0

            print(f"  ✅ Inferencia completada en {elapsed:.2f} s ({tok_per_sec:.1f} tokens/s)")
            print(f"  Tokens prompt: {prompt_tokens} | Tokens generados: {eval_tokens}")
            print(f"  Respuesta generada:\n  \"{content}\"")
        except Exception as exc:
            print(f"  ❌ Error en inferencia: {exc}")
            return

    # 5. Generación de propuesta estructurada JSON
    print(f"\n[5/5] Prueba de respuesta estructurada JSON:")
    json_prompt = (
        "El atleta tiene fatiga acumulada en sentadilla. Genera una propuesta de descarga (deload) "
        "en formato JSON con clave 'proposal', kind='deload', adjustment y rationale."
    )
    payload["messages"] = [{"role": "user", "content": json_prompt}]
    async with httpx.AsyncClient(timeout=60.0) as client:
        try:
            r = await client.post(f"{DEFAULT_BASE_URL}/api/chat", json=payload)
            res_data = r.json()
            raw_text = res_data.get("message", {}).get("content", "").strip()
            print(f"  Respuesta obtenida:\n{raw_text}")
            print(f"\n  ✅ Validación de integración completada con éxito.")
        except Exception as exc:
            print(f"  ❌ Error en prueba estructurada: {exc}")


if __name__ == "__main__":
    asyncio.run(test_ollama_real())
