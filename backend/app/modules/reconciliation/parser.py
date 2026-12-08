"""Lectura de extractos bancarios en CSV (separador ; o ,). Solo abonos: importes <= 0 se descartan."""

import csv
import io
import unicodedata
from dataclasses import dataclass
from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

MAX_ROWS = 5000
_ALIASES = {
    "date": {"fecha", "date", "fecha operacion", "fecha operación", "f. operacion", "f.operacion", "fecha valor"},
    "amount": {"importe", "amount", "cantidad", "importe eur", "importe (eur)"},
    "concept": {"concepto", "concept", "descripcion", "descripción", "detalle", "description"},
    "reference": {"referencia", "reference", "ref", "referencia 1", "referencia1"},
}


@dataclass(frozen=True)
class BankRow:
    txn_date: date
    amount_cents: int
    concept: str | None
    reference: str | None


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s.strip().lower())
    return "".join(c for c in s if not unicodedata.combining(c))


def _column_map(header: list[str]) -> dict[str, int]:
    found: dict[str, int] = {}
    for idx, name in enumerate(header):
        n = _norm(name)
        for key, aliases in _ALIASES.items():
            if key not in found and (n in aliases or _norm(n) in {_norm(a) for a in aliases}):
                found[key] = idx
    if "date" not in found or "amount" not in found:
        raise ValueError("El CSV necesita columnas de fecha e importe (p. ej. fecha;importe;concepto)")
    return found


def _parse_date(raw: str) -> date:
    raw = raw.strip()
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y"):
        try:
            return datetime.strptime(raw, fmt).date()
        except ValueError:
            continue
    raise ValueError(f"Fecha no válida: {raw!r}")


def _parse_cents(raw: str) -> int:
    s = raw.strip().replace("€", "").replace(" ", "").replace(" ", "")
    if "," in s and "." in s:
        # El último separador es el decimal: 1.234,56 o 1,234.56
        if s.rfind(",") > s.rfind("."):
            s = s.replace(".", "").replace(",", ".")
        else:
            s = s.replace(",", "")
    else:
        s = s.replace(",", ".")
    try:
        value = Decimal(s)
    except InvalidOperation as exc:
        raise ValueError(f"Importe no válido: {raw!r}") from exc
    return int((value * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def parse_bank_csv(text: str) -> tuple[list[BankRow], int]:
    """Devuelve (abonos, nº de cargos descartados)."""
    first = text.lstrip("﻿").split("\n", 1)[0]
    delimiter = ";" if first.count(";") >= first.count(",") else ","
    reader = csv.reader(io.StringIO(text.lstrip("﻿")), delimiter=delimiter)
    try:
        header = next(reader)
    except StopIteration as exc:
        raise ValueError("El CSV está vacío") from exc
    cols = _column_map(header)
    rows: list[BankRow] = []
    debits = 0
    for line_no, rec in enumerate(reader, start=2):
        if not any(c.strip() for c in rec):
            continue
        if len(rows) + debits >= MAX_ROWS:
            raise ValueError(f"Máximo {MAX_ROWS} movimientos por importación")

        def cell(key: str, rec: list[str] = rec) -> str | None:
            i = cols.get(key)
            return rec[i].strip() if i is not None and i < len(rec) and rec[i].strip() else None

        try:
            txn_date = _parse_date(cell("date") or "")
            amount = _parse_cents(cell("amount") or "")
        except ValueError as exc:
            raise ValueError(f"Línea {line_no}: {exc}") from exc
        if amount <= 0:
            debits += 1
            continue
        rows.append(BankRow(txn_date, amount, cell("concept"), cell("reference")))
    return rows, debits
