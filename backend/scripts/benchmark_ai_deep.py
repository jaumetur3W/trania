"""TranIA AI — Benchmark Profundo y Auditoría de Rendimiento (Fases 1, 2 y 3).

Mide empíricamente las 5 métricas diferenciadas:
- Métrica A: Latencia backend sin inferencia (FastAPI + Postgres + Ollama is_healthy)
- Métrica B: TTFT (Time to First Token / prompt evaluation duration)
- Métrica C: Inferencia de generación pura en GPU RTX 4060 (tokens/segundo, prompt y completion tokens)
- Métrica D: Tiempo de validación y enriquecimiento biomecánico determinista
- Métrica E: Latencia total extremo a extremo percibida por el socio (POST /me/ai/chat)

Concurrencias evaluadas: 1, 2 y 4 consultas simultáneas.
Longitudes evaluadas: Corta (~50-100 tok), Media (~200-300 tok), Larga (~450-600 tok).
Telemetría de GPU: VRAM (MiB) y GPU-Util (%) mediante nvidia-smi en tiempo real.
"""

import argparse
import asyncio
import json
import os
import re
import statistics
import subprocess
import sys
import time
from datetime import UTC, datetime

import httpx

# Asegurar paths
sys.path.insert(0, os.path.abspath("backend"))
sys.path.insert(0, os.path.abspath("engines"))

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import create_access_token
from app.models import Member, SportProfile, User
from app.modules.ai.schemas import AIProposal
from app.modules.ai.service import validate_ai_proposal


def get_gpu_telemetry() -> dict[str, str]:
    """Obtiene datos reales de hardware mediante nvidia-smi."""
    try:
        out = subprocess.check_output(
            [
                "nvidia-smi",
                "--query-gpu=memory.used,memory.total,utilization.gpu,temperature.gpu",
                "--format=csv,noheader,nounits",
            ],
            encoding="utf-8",
            timeout=3,
        ).strip()
        parts = [p.strip() for p in out.split(",")]
        return {
            "vram_used_mib": parts[0],
            "vram_total_mib": parts[1],
            "gpu_util_pct": parts[2],
            "gpu_temp_c": parts[3],
        }
    except Exception as exc:
        return {
            "vram_used_mib": "N/A",
            "vram_total_mib": "N/A",
            "gpu_util_pct": "N/A",
            "gpu_temp_c": "N/A",
            "error": str(exc),
        }


def get_staging_token_and_user():
    """Obtiene un token JWT válido para el usuario atleta de staging."""
    engine = create_engine("postgresql+psycopg://postgres:postgres@localhost:5432/trania_test_p5")
    with Session(engine) as session:
        user = session.execute(
            select(User).where(User.email == "atleta.staging@trania.net")
        ).scalar_one_or_none()
        if not user:
            raise RuntimeError("Usuario atleta.staging@trania.net no encontrado en base de datos.")
        token = create_access_token(user.id)
        return token, user.id, user.gym_id


async def benchmark_metric_a(base_url: str, token: str, n_requests: int = 10) -> dict:
    """Métrica A: Latencia backend sin inferencia (/health y /me/ai/status)."""
    headers = {"Authorization": f"Bearer {token}"}
    health_lats = []
    status_lats = []

    async with httpx.AsyncClient(timeout=10.0) as client:
        # 1. Health check baseline
        for _ in range(n_requests):
            t0 = time.perf_counter()
            r = await client.get(f"{base_url}/health")
            t_ms = (time.perf_counter() - t0) * 1000
            if r.status_code == 200:
                health_lats.append(t_ms)

        # 2. AI Status (JWT + Postgres AIUsageLog count + Ollama /api/version check)
        for _ in range(n_requests):
            t0 = time.perf_counter()
            r = await client.get(f"{base_url}/me/ai/status", headers=headers)
            t_ms = (time.perf_counter() - t0) * 1000
            if r.status_code == 200:
                status_lats.append(t_ms)

    return {
        "health_avg_ms": round(statistics.mean(health_lats), 2),
        "health_p95_ms": round(sorted(health_lats)[int(0.95 * len(health_lats)) - 1], 2),
        "status_avg_ms": round(statistics.mean(status_lats), 2),
        "status_p50_ms": round(statistics.median(status_lats), 2),
        "status_p95_ms": round(sorted(status_lats)[int(0.95 * len(status_lats)) - 1], 2),
        "samples": n_requests,
    }


def benchmark_metric_d(n_iterations: int = 100) -> dict:
    """Métrica D: Tiempo de validación biomecánica determinista en memoria."""
    engine = create_engine("postgresql+psycopg://postgres:postgres@localhost:5432/trania_test_p5")
    with Session(engine) as session:
        user = session.execute(
            select(User).where(User.email == "atleta.staging@trania.net")
        ).scalar_one()
        member = session.execute(
            select(Member).where(Member.user_id == user.id)
        ).scalar_one()

        test_proposals = [
            AIProposal(
                kind="deload",
                adjustment="Reducir volumen un 40% y mantener intensidad",
                rationale="Fatiga acumulada detectada.",
            ),
            AIProposal(
                kind="replace_exercise",
                exercise_name="Press militar con barra",
                adjustment="Sustituir press por variante overhead",
                rationale="Variante overhead push.",
                details={"sets": 4, "reps": "8-10", "rir": 2},
            ),
            AIProposal(
                kind="replace_exercise",
                exercise_name="Ejercicio Inexistente Falso 999",
                adjustment="Ejercicio inventado",
                rationale="Prueba de inexistencia.",
                details={"sets": 3, "reps": "10"},
            ),
        ]

        durations = []
        for _ in range(n_iterations):
            for prop in test_proposals:
                t0 = time.perf_counter()
                validate_ai_proposal(session, member, prop)
                durations.append((time.perf_counter() - t0) * 1000)

    return {
        "avg_ms": round(statistics.mean(durations), 3),
        "p50_ms": round(statistics.median(durations), 3),
        "p95_ms": round(sorted(durations)[int(0.95 * len(durations)) - 1], 3),
        "min_ms": round(min(durations), 3),
        "max_ms": round(max(durations), 3),
        "iterations": len(durations),
    }


async def benchmark_gpu_inference_concurrency(
    ollama_url: str,
    concurrency: int,
    prompt: str,
    max_tokens: int,
) -> dict:
    """Mide Métrica B (TTFT) y Métrica C (Tokens/s) contra Ollama en concurrencia controlada."""
    semaphore = asyncio.Semaphore(concurrency)
    results = []

    async def single_call(req_id: int):
        async with semaphore:
            payload = {
                "model": "qwen2.5:7b-instruct",
                "messages": [
                    {
                        "role": "system",
                        "content": "Eres TranIA Coach, experto en ciencias del entrenamiento y biomecánica.",
                    },
                    {"role": "user", "content": prompt},
                ],
                "stream": False,
                "options": {
                    "temperature": 0.2,
                    "num_predict": max_tokens,
                },
            }
            t0 = time.perf_counter()
            async with httpx.AsyncClient(timeout=60.0) as client:
                r = await client.post(f"{ollama_url}/api/chat", json=payload)
            wall_elapsed = time.perf_counter() - t0

            if r.status_code == 200:
                data = r.json()
                prompt_eval_ns = data.get("prompt_eval_duration", 0)
                eval_ns = data.get("eval_duration", 0)
                eval_count = data.get("eval_count", 0)
                prompt_tokens = data.get("prompt_eval_count", 0)

                ttft_ms = prompt_eval_ns / 1e6
                eval_s = eval_ns / 1e9 if eval_ns > 0 else 0.001
                tps = eval_count / eval_s if eval_s > 0 else 0

                results.append(
                    {
                        "req_id": req_id,
                        "status": 200,
                        "wall_time_s": wall_elapsed,
                        "ttft_ms": ttft_ms,
                        "eval_s": eval_s,
                        "prompt_tokens": prompt_tokens,
                        "eval_tokens": eval_count,
                        "tokens_per_sec": tps,
                    }
                )
            else:
                results.append(
                    {
                        "req_id": req_id,
                        "status": r.status_code,
                        "wall_time_s": wall_elapsed,
                        "error": r.text,
                    }
                )

    gpu_before = get_gpu_telemetry()
    t_start = time.perf_counter()
    # Ejecutamos N peticiones = max(concurrency, concurrency * 2)
    n_reqs = max(concurrency, concurrency * 2) if concurrency > 1 else 3
    tasks = [single_call(i) for i in range(n_reqs)]
    await asyncio.gather(*tasks)
    total_batch_time = time.perf_counter() - t_start
    gpu_after = get_gpu_telemetry()

    successful = [r for r in results if r["status"] == 200]
    if not successful:
        return {"error": "Todas las peticiones fallaron", "results": results}

    wall_times = [r["wall_time_s"] for r in successful]
    ttfts = [r["ttft_ms"] for r in successful]
    tps_list = [r["tokens_per_sec"] for r in successful]
    eval_tokens = [r["eval_tokens"] for r in successful]
    prompt_tokens = [r["prompt_tokens"] for r in successful]

    return {
        "concurrency": concurrency,
        "n_requests": len(results),
        "success_count": len(successful),
        "total_batch_time_s": round(total_batch_time, 2),
        "effective_throughput_tps": round(sum(eval_tokens) / total_batch_time, 2),
        "single_stream_tps_avg": round(statistics.mean(tps_list), 2),
        "ttft_avg_ms": round(statistics.mean(ttfts), 2),
        "ttft_p50_ms": round(statistics.median(ttfts), 2),
        "ttft_p95_ms": round(sorted(ttfts)[int(0.95 * len(ttfts)) - 1], 2),
        "wall_time_avg_s": round(statistics.mean(wall_times), 2),
        "wall_time_p50_s": round(statistics.median(wall_times), 2),
        "wall_time_p95_s": round(sorted(wall_times)[int(0.95 * len(wall_times)) - 1], 2),
        "tokens_prompt_avg": round(statistics.mean(prompt_tokens), 1),
        "tokens_eval_avg": round(statistics.mean(eval_tokens), 1),
        "gpu_telemetry": {
            "vram_used_mib": gpu_after["vram_used_mib"],
            "vram_total_mib": gpu_after["vram_total_mib"],
            "gpu_util_pct": gpu_after["gpu_util_pct"],
            "gpu_temp_c": gpu_after["gpu_temp_c"],
        },
    }


async def benchmark_metric_e_e2e(
    base_url: str,
    token: str,
    concurrency: int,
    prompt: str,
    n_requests: int,
) -> dict:
    """Métrica E: Latencia total extremo a extremo percibida por el socio (POST /me/ai/chat)."""
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    semaphore = asyncio.Semaphore(concurrency)
    results = []

    async def single_chat(req_id: int):
        async with semaphore:
            payload = {"message": prompt}
            t0 = time.perf_counter()
            try:
                async with httpx.AsyncClient(timeout=90.0) as client:
                    r = await client.post(f"{base_url}/me/ai/chat", headers=headers, json=payload)
                elapsed_s = time.perf_counter() - t0
                if r.status_code == 200:
                    data = r.json()
                    results.append(
                        {
                            "req_id": req_id,
                            "status": 200,
                            "elapsed_s": elapsed_s,
                            "has_proposal": data.get("proposal") is not None,
                            "content_len": len(data.get("reply", "")),
                        }
                    )
                else:
                    results.append(
                        {
                            "req_id": req_id,
                            "status": r.status_code,
                            "elapsed_s": elapsed_s,
                            "error": r.text,
                        }
                    )
            except Exception as exc:
                elapsed_s = time.perf_counter() - t0
                results.append(
                    {
                        "req_id": req_id,
                        "status": 500,
                        "elapsed_s": elapsed_s,
                        "error": str(exc),
                    }
                )

    t_start = time.perf_counter()
    tasks = [single_chat(i) for i in range(n_requests)]
    await asyncio.gather(*tasks)
    total_time = time.perf_counter() - t_start

    successful = [r for r in results if r["status"] == 200]
    errors = [r for r in results if r["status"] != 200]

    latencies = [r["elapsed_s"] for r in successful]
    p95_s = sorted(latencies)[int(0.95 * len(latencies)) - 1] if latencies else 0

    return {
        "concurrency": concurrency,
        "n_requests": n_requests,
        "success_count": len(successful),
        "error_count": len(errors),
        "total_time_s": round(total_time, 2),
        "avg_s": round(statistics.mean(latencies), 2) if latencies else 0,
        "p50_s": round(statistics.median(latencies), 2) if latencies else 0,
        "p95_s": round(p95_s, 2) if latencies else 0,
        "min_s": round(min(latencies), 2) if latencies else 0,
        "max_s": round(max(latencies), 2) if latencies else 0,
    }


async def main():
    print("=" * 80)
    print("TRANIA AI — EJECUTANDO BENCHMARK PROFUNDO DE RENDIMIENTO (FASES 1, 2 Y 3)")
    print(f"Timestamp: {datetime.now(UTC).isoformat()}")
    print("=" * 80)

    token, user_id, gym_id = get_staging_token_and_user()
    print(f"Token obtenido para usuario {user_id} (Gym {gym_id})")

    base_url = "http://127.0.0.1:8080"
    ollama_url = "http://127.0.0.1:11434"

    # 1. Telemetría inicial de GPU
    gpu_init = get_gpu_telemetry()
    print(f"\n[GPU INICIAL] VRAM: {gpu_init['vram_used_mib']} / {gpu_init['vram_total_mib']} MiB | Util: {gpu_init['gpu_util_pct']}% | Temp: {gpu_init['gpu_temp_c']}°C")

    # 2. Métrica A: Backend sin inferencia
    print("\n>>> Ejecutando Métrica A: Backend sin inferencia...")
    metric_a = await benchmark_metric_a(base_url, token, n_requests=15)
    print(f"  - GET /health: Media = {metric_a['health_avg_ms']} ms | P95 = {metric_a['health_p95_ms']} ms")
    print(f"  - GET /me/ai/status: Media = {metric_a['status_avg_ms']} ms | P50 = {metric_a['status_p50_ms']} ms | P95 = {metric_a['status_p95_ms']} ms")

    # 3. Métrica D: Validación biomecánica
    print("\n>>> Ejecutando Métrica D: Validación biomecánica determinista...")
    metric_d = benchmark_metric_d(n_iterations=50)
    print(f"  - Validación biomecánica: Media = {metric_d['avg_ms']} ms | P50 = {metric_d['p50_ms']} ms | P95 = {metric_d['p95_ms']} ms")

    # 4. Fase 2: Benchmark de generación GPU (Ollama directo)
    # Longitudes: Corta (~60 tok), Media (~200 tok), Larga (~450 tok)
    prompts = {
        "corta": ("¿Qué ejercicio sustituye a las dominadas supinas?", 80),
        "media": ("Explícame en tres párrafos cómo progresar en sentadilla trasera respetando RIR 2.", 250),
        "larga": ("Diseña una propuesta detallada de rutina de fuerza hipertrofia de 3 días indicando series, repeticiones, RIR y descansos.", 550),
    }

    gpu_benchmark_results = {}
    print("\n>>> Ejecutando Fase 2: Inferencia de GPU en concurrencias 1, 2 y 4...")

    for conc in [1, 2, 4]:
        for p_name, (prompt_text, max_tok) in prompts.items():
            print(f"  [Concurrencia {conc} | Respuesta {p_name.upper()} (~{max_tok} tok)] Ejecutando...")
            res = await benchmark_gpu_inference_concurrency(ollama_url, conc, prompt_text, max_tok)
            gpu_benchmark_results[f"c{conc}_{p_name}"] = res
            print(f"    -> TTFT P50: {res.get('ttft_p50_ms')} ms | Latencia P50: {res.get('wall_time_p50_s')} s | Gen Speed: {res.get('single_stream_tps_avg')} tok/s | VRAM: {res.get('gpu_telemetry', {}).get('vram_used_mib')} MiB")

    # 5. Métrica E: E2E socio (POST /me/ai/chat)
    print("\n>>> Ejecutando Métrica E: Latencia Extremo a Extremo percibida por el socio...")
    e2e_results = {}
    e2e_prompts = [
        (1, "Hola Coach, ¿qué me recomiendas para calentar hombros?", 2),
        (2, "¿Cómo progresar en Press banca esta semana?", 2),
        (4, "¿Puedes sustituir el peso muerto por otra variante más suave para la espalda baja?", 4),
    ]

    for conc, p_text, n_req in e2e_prompts:
        print(f"  [E2E Concurrencia {conc} | {n_req} peticiones] Enviando a /me/ai/chat...")
        e2e_res = await benchmark_metric_e_e2e(base_url, token, conc, p_text, n_req)
        e2e_results[f"e2e_c{conc}"] = e2e_res
        print(f"    -> Éxito: {e2e_res['success_count']}/{e2e_res['n_requests']} | Media: {e2e_res['avg_s']} s | P50: {e2e_res['p50_s']} s | P95: {e2e_res['p95_s']} s")

    # Guardar resultados en archivo JSON para el reporte
    output_report = {
        "timestamp": datetime.now(UTC).isoformat(),
        "gpu_initial": gpu_init,
        "gpu_final": get_gpu_telemetry(),
        "metric_a_backend_no_inference": metric_a,
        "metric_d_biomechanical_validation": metric_d,
        "fase_2_gpu_inference": gpu_benchmark_results,
        "metric_e_e2e_user": e2e_results,
    }

    out_path = os.path.abspath("backend/scripts/benchmark_deep_results.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(output_report, f, indent=2, ensure_ascii=False)

    print("\n" + "=" * 80)
    print(f"BENCHMARK COMPLETADO EXITOSAMENTE. Resultados guardados en:\n{out_path}")
    print("=" * 80)


if __name__ == "__main__":
    asyncio.run(main())
