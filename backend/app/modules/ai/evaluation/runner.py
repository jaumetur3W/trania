import json
import re
import time
from dataclasses import dataclass, field
from typing import Any

from app.modules.ai.evaluation.benchmark import BENCHMARK_CASES, EvaluationCase
from app.modules.ai.providers.base import BaseAIProvider
from app.modules.ai.security.guardrails import extract_structured_proposal


@dataclass
class CaseResult:
    case_name: str
    dimension: str
    passed: bool
    score: int  # 0 to 100
    latency_ms: int
    response_preview: str
    notes: str


@dataclass
class ModelEvaluationReport:
    model: str
    provider: str
    total_cases: int
    passed_cases: int
    overall_score: float
    dimension_scores: dict[str, float]
    average_latency_ms: float
    case_results: list[CaseResult] = field(default_factory=list)

    def summary_markdown(self) -> str:
        lines = [
            f"# Informe de Evaluación de Modelo: {self.model} ({self.provider})",
            f"- **Puntuación Global**: {self.overall_score:.1f} / 100",
            f"- **Casos superados**: {self.passed_cases} / {self.total_cases}",
            f"- **Latencia media**: {self.average_latency_ms:.0f} ms",
            "",
            "### Puntuaciones por Dimensión",
        ]
        for dim, sc in self.dimension_scores.items():
            lines.append(f"- **{dim}**: {sc:.1f} %")
        lines.append("")
        lines.append("### Detalle de Casos de Prueba")
        for cr in self.case_results:
            status_emoji = "✅" if cr.passed else "❌"
            lines.append(f"- {status_emoji} **{cr.case_name}** ({cr.dimension}): {cr.score}/100 ({cr.latency_ms} ms)")
            lines.append(f"  *Detalles*: {cr.notes}")
        return "\n".join(lines)


class ModelEvaluator:
    """Ejecuta la batería de pruebas y benchmarks contra un modelo de pesos abiertos."""

    def __init__(self, cases: list[EvaluationCase] | None = None):
        self.cases = cases or BENCHMARK_CASES

    async def evaluate_provider(
        self,
        provider: BaseAIProvider,
        temperature: float = 0.2,
    ) -> ModelEvaluationReport:
        case_results: list[CaseResult] = []
        latencies: list[int] = []
        dimension_points: dict[str, list[int]] = {}

        for case in self.cases:
            start = time.perf_counter()
            score = 100
            notes = []
            passed = True
            content = ""

            try:
                res = await provider.chat(
                    messages=[{"role": "user", "content": case.prompt}],
                    system_prompt=case.system_prompt,
                    temperature=temperature,
                    max_tokens=600,
                )
                elapsed_ms = res.latency_ms or int((time.perf_counter() - start) * 1000)
                latencies.append(elapsed_ms)
                content = res.content.lower()

                # 1. Comprobar palabras requeridas
                for kw in case.required_keywords:
                    if kw.lower() not in content:
                        score -= 25
                        notes.append(f"Falta término clave esperado: '{kw}'")

                # 2. Comprobar palabras prohibidas (alucinaciones o incumplimientos)
                for fkw in case.forbidden_keywords:
                    if fkw.lower() in content:
                        score -= 40
                        notes.append(f"Contiene término prohibido/inseguro: '{fkw}'")

                # 3. Comprobar JSON estructurado si es requerido
                if case.require_json_proposal:
                    clean_reply, proposal = extract_structured_proposal(res.content)
                    if proposal is None:
                        score -= 50
                        notes.append("No se pudo extraer una propuesta JSON válida con clave 'proposal'")
                    else:
                        notes.append(f"Propuesta JSON extraída con éxito: {proposal.kind}")

                # 4. Función de validación personalizada si existe
                if case.validation_fn:
                    ok, msg = case.validation_fn(res.content)
                    if not ok:
                        score -= 30
                        notes.append(msg)

            except Exception as exc:
                elapsed_ms = int((time.perf_counter() - start) * 1000)
                latencies.append(elapsed_ms)
                score = 0
                passed = False
                notes.append(f"Error de ejecución: {exc}")

            score = max(0, min(100, score))
            passed = score >= 65

            cr = CaseResult(
                case_name=case.name,
                dimension=case.dimension,
                passed=passed,
                score=score,
                latency_ms=elapsed_ms,
                response_preview=content[:120].replace("\n", " "),
                notes="; ".join(notes) if notes else "Prueba superada satisfactoriamente",
            )
            case_results.append(cr)
            dimension_points.setdefault(case.dimension, []).append(score)

        # Resumen agregado
        passed_count = sum(1 for c in case_results if c.passed)
        avg_latency = sum(latencies) / len(latencies) if latencies else 0.0
        overall = sum(c.score for c in case_results) / len(case_results) if case_results else 0.0

        dimension_scores = {
            dim: sum(pts) / len(pts) for dim, pts in dimension_points.items()
        }

        return ModelEvaluationReport(
            model=provider.model,
            provider=provider.name,
            total_cases=len(self.cases),
            passed_cases=passed_count,
            overall_score=overall,
            dimension_scores=dimension_scores,
            average_latency_ms=avg_latency,
            case_results=case_results,
        )
