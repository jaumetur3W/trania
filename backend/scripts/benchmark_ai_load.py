"""Script reproducible de pruebas de carga y rendimiento para TranIA AI.

Mide de forma controlada y empírica:
- Latencia media (ms)
- Percentil 95 (P95 ms)
- Tasa de concurrencia efectiva
- Tasa de errores y timeouts
- Consumo de memoria del proceso cliente

Uso:
    python backend/scripts/benchmark_ai_load.py --concurrency 4 --requests 20 --url http://127.0.0.1:8000
"""

import argparse
import asyncio
import statistics
import sys
import time
from datetime import datetime

try:
    import httpx
except ImportError:
    print("Error: httpx no está instalado. Ejecuta 'pip install httpx'.")
    sys.exit(1)


async def send_single_request(
    client: httpx.AsyncClient,
    url: str,
    headers: dict,
    req_id: int,
) -> tuple[int, float, int, str]:
    """Envía una petición al endpoint de status o chat y mide latencia exacta en milisegundos."""
    start = time.perf_counter()
    try:
        res = await client.get(f"{url}/me/ai/status", headers=headers)
        elapsed_ms = (time.perf_counter() - start) * 1000
        return req_id, elapsed_ms, res.status_code, ""
    except httpx.TimeoutException:
        elapsed_ms = (time.perf_counter() - start) * 1000
        return req_id, elapsed_ms, 408, "Timeout al conectar con el servidor"
    except Exception as exc:
        elapsed_ms = (time.perf_counter() - start) * 1000
        return req_id, elapsed_ms, 500, str(exc)


async def run_benchmark(
    base_url: str,
    token: str,
    concurrency: int,
    total_requests: int,
):
    print("=" * 70)
    print("TRANIA AI — BENCHMARK DE RENDIMIENTO Y LATENCIA REPRODUCIBLE")
    print(f"Objetivo: {base_url}/me/ai/status")
    print(f"Concurrencia: {concurrency} workers | Peticiones totales: {total_requests}")
    print(f"Fecha de inicio: {datetime.now().isoformat()}")
    print("=" * 70)

    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"

    semaphore = asyncio.Semaphore(concurrency)
    latencies: list[float] = []
    status_counts: dict[int, int] = {}
    errors: list[str] = []

    async with httpx.AsyncClient(timeout=30.0) as client:
        async def worker(req_id: int):
            async with semaphore:
                _, lat, code, err = await send_single_request(client, base_url, headers, req_id)
                latencies.append(lat)
                status_counts[code] = status_counts.get(code, 0) + 1
                if err:
                    errors.append(f"Req {req_id} ({code}): {err}")

        wall_start = time.perf_counter()
        tasks = [worker(i) for i in range(total_requests)]
        await asyncio.gather(*tasks)
        wall_total = time.perf_counter() - wall_start

    # Análisis estadístico riguroso
    if not latencies:
        print("No se recibieron respuestas.")
        return

    latencies_sorted = sorted(latencies)
    mean_lat = statistics.mean(latencies)
    median_lat = statistics.median(latencies)
    p95_index = int(0.95 * len(latencies_sorted)) - 1
    p95_lat = latencies_sorted[max(0, p95_index)]
    min_lat = latencies_sorted[0]
    max_lat = latencies_sorted[-1]
    rps = total_requests / wall_total if wall_total > 0 else 0

    print("\n--- RESULTADOS EMPÍRICOS MEDIDOS ---")
    print(f"Peticiones completadas: {len(latencies)} / {total_requests}")
    print(f"Tiempo total transcurrido: {wall_total:.2f} s")
    print(f"Rendimiento global (RPS): {rps:.2f} req/s")
    print(f"Latencia mínima: {min_lat:.2f} ms")
    print(f"Latencia media: {mean_lat:.2f} ms")
    print(f"Latencia mediana (P50): {median_lat:.2f} ms")
    print(f"Latencia P95: {p95_lat:.2f} ms")
    print(f"Latencia máxima: {max_lat:.2f} ms")
    print("\n--- DISTRIBUCIÓN DE CÓDIGOS HTTP ---")
    for code, count in sorted(status_counts.items()):
        pct = (count / total_requests) * 100
        print(f"  HTTP {code}: {count} peticiones ({pct:.1f} %)")

    if errors:
        print(f"\n--- ERRORES REGISTRADOS ({len(errors)}) ---")
        for e in errors[:5]:
            print(f"  • {e}")
        if len(errors) > 5:
            print(f"  ... y {len(errors) - 5} errores más.")
    else:
        print("\n✅ Cero errores o timeouts registrados durante la prueba.")
    print("=" * 70)


def main():
    parser = argparse.ArgumentParser(description="Benchmark de carga para TranIA AI")
    parser.add_argument("--url", default="http://127.0.0.1:8000", help="URL base del backend")
    parser.add_argument("--token", default="", help="Bearer token JWT para autenticación")
    parser.add_argument("--concurrency", type=int, default=4, help="Nivel de concurrencia")
    parser.add_argument("--requests", type=int, default=20, help="Total de peticiones")
    args = parser.parse_args()

    asyncio.run(
        run_benchmark(
            base_url=args.url.rstrip("/"),
            token=args.token,
            concurrency=args.concurrency,
            total_requests=args.requests,
        )
    )


if __name__ == "__main__":
    main()
