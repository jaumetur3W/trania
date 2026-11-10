"""Batería de pruebas de evaluación real contra el modelo Qwen 2.5 7B Instruct en vivo.

Ejecutar cuando el servidor Ollama o vLLM esté arrancado:
    python backend/scripts/run_qwen_eval_live.py
"""

import asyncio
import os
import sys

# Asegurar que backend y engines estén en sys.path
sys.path.insert(0, os.path.abspath("backend"))
sys.path.insert(0, os.path.abspath("engines"))

from app.modules.ai.evaluation.runner import ModelEvaluator
from app.modules.ai.providers import get_ai_provider


async def run_live_eval():
    print("=" * 70)
    print("TRANIA AI — EVALUACIÓN REAL DE MODELO EN VIVO (QWEN 2.5 7B INSTRUCT)")
    print("=" * 70)

    provider = get_ai_provider()
    is_healthy = await provider.is_healthy()
    if not is_healthy:
        print(f"❌ El proveedor '{provider.name}' no está disponible o no responde.")
        print(f"   Asegúrate de que el servidor esté corriendo en '{provider.base_url}'.")
        print("   Ejecuta: docs/setup-ollama.ps1 (en Windows) o docs/setup-ollama.sh (en Linux).")
        return 1

    print(f"✅ Conectado al proveedor '{provider.name}' en '{provider.base_url}'.")
    print(f"   Modelo objetivo: '{provider.model}'")
    print("   Iniciando batería de 5 dimensiones de evaluación...")

    evaluator = ModelEvaluator()
    report = await evaluator.evaluate_provider(provider)

    print("\n" + report.summary_markdown())
    print("\n" + "=" * 70)
    if report.passed_cases == report.total_cases:
        print("🎉 TODOS LOS CASOS DE EVALUACIÓN SUPERADOS EXITOSAMENTE")
        return 0
    else:
        print(f"⚠️ {report.total_cases - report.passed_cases} CASOS REQUIRIERON REVISIÓN")
        return 2


if __name__ == "__main__":
    code = asyncio.run(run_live_eval())
    sys.exit(code or 0)
