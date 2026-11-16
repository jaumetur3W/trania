"""Importación de socios desde CSV exportado por Glofox, Mindbody o Excel/Google Sheets.

Funciones puras (sin BD ni FastAPI). Columnas reconocidas tras normalizar (minúsculas, sin acentos ni signos):
  nombre:    first name, firstname, nombre, first_name       apellidos: last name, lastname, apellido(s), surname
  nombre completo (si no hay columnas separadas): name, full name, nombre completo
  email:     email, e-mail, correo                           teléfono:  phone, mobile phone, telefono, phone number
  alta:      joined, start date, fecha alta, join date, fecha de alta, registration date
  notas:     notes, notas
  pago histórico (opcional, un pago 'pagado' por socio): amount, importe, price, precio, paid, amount paid
                                                             fecha pago: payment date, fecha pago, fecha de pago, paid on
"""
import csv
import io
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal, InvalidOperation

from app.modules.portability.parser import MAX_BYTES, MAX_ROWS, CsvFormatError, normalize, parse_date

_COLUMNS = {
    "first_name": ("first name", "firstname", "nombre", "first_name", "given name"),
    "last_name": ("last name", "lastname", "apellidos", "apellido", "last_name", "surname", "apellidos y nombre"),
    "full_name": ("name", "full name", "nombre completo", "client name"),
    "email": ("email", "e mail", "correo", "correo electronico", "email address"),
    "phone": ("phone", "mobile phone", "telefono", "phone number", "mobile", "movil", "celular"),
    "joined": ("joined", "start date", "fecha alta", "join date", "fecha de alta", "registration date", "membership start"),
    "notes": ("notes", "notas", "comentarios"),
    "amount": ("amount", "importe", "price", "precio", "paid", "amount paid", "importe pagado"),
    "paid_at": ("payment date", "fecha pago", "fecha de pago", "paid on", "paid at"),
}


@dataclass(frozen=True)
class ImportedMember:
    line: int
    first_name: str
    last_name: str
    email: str | None
    phone: str | None
    joined_at: date | None
    notes: str | None
    amount_cents: int | None
    paid_at: date | None


@dataclass
class ParseResult:
    members: list[ImportedMember] = field(default_factory=list)
    errors: list[tuple[int, str]] = field(default_factory=list)


def _cell(row: list[str], index: dict[str, int], key: str) -> str:
    i = index.get(key)
    return row[i].strip() if i is not None and i < len(row) else ""


def _amount_cents(raw: str) -> int | None:
    """Acepta '49,90 €', '49.90', '1.250,00'. Devuelve céntimos o None si no es un importe positivo."""
    cleaned = "".join(ch for ch in raw if ch.isdigit() or ch in ".,-")
    if not cleaned:
        return None
    if "," in cleaned and "." in cleaned:
        cleaned = cleaned.replace(".", "").replace(",", ".") if cleaned.rfind(",") > cleaned.rfind(".") else cleaned.replace(",", "")
    else:
        cleaned = cleaned.replace(",", ".")
    try:
        value = Decimal(cleaned)
    except InvalidOperation:
        return None
    cents = int((value * 100).quantize(Decimal("1")))
    return cents if cents > 0 else None


def _date(raw: str) -> date | None:
    parsed = parse_date(raw) if raw else None
    return parsed.date() if parsed else None


def parse_members_csv(data: bytes) -> ParseResult:
    if len(data) > MAX_BYTES:
        raise CsvFormatError(f"El archivo supera el máximo de {MAX_BYTES // (1024 * 1024)} MB")
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise CsvFormatError("El archivo no está codificado en UTF-8 (guárdalo como CSV UTF-8)") from None
    if not text.strip():
        raise CsvFormatError("El archivo está vacío")
    first_line = text.splitlines()[0]
    delimiter = max(",;\t", key=first_line.count)
    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    header = next(reader, [])
    index: dict[str, int] = {}
    for i, name in enumerate(header):
        n = normalize(name)
        for key, names in _COLUMNS.items():
            if n in names and key not in index:
                index[key] = i
    has_name = "first_name" in index or "full_name" in index
    if not has_name:
        raise CsvFormatError("Falta la columna de nombre (first name / nombre / name)")

    result = ParseResult()
    for line, row in enumerate(reader, start=2):
        if not any(c.strip() for c in row):
            continue
        if line - 1 > MAX_ROWS:
            raise CsvFormatError(f"El archivo supera el máximo de {MAX_ROWS} filas")
        first = _cell(row, index, "first_name")
        last = _cell(row, index, "last_name")
        if not first and not last:
            full = _cell(row, index, "full_name").split(maxsplit=1)
            first, last = (full[0], full[1] if len(full) > 1 else "") if full else ("", "")
        if not first:
            result.errors.append((line, "Falta el nombre del socio"))
            continue
        if not last:
            last = "-"  # la columna es obligatoria en el modelo; se marca para revisar
        email = _cell(row, index, "email").lower() or None
        if email and ("@" not in email or len(email) > 254):
            result.errors.append((line, f"Email no válido: «{email}» (se importa sin email)"))
            email = None
        raw_amount = _cell(row, index, "amount")
        amount = _amount_cents(raw_amount) if raw_amount else None
        if raw_amount and amount is None:
            result.errors.append((line, f"Importe no reconocido: «{raw_amount}» (se importa sin pago)"))
        result.members.append(ImportedMember(
            line=line,
            first_name=first[:100],
            last_name=last[:150],
            email=email,
            phone=_cell(row, index, "phone")[:40] or None,
            joined_at=_date(_cell(row, index, "joined")),
            notes=_cell(row, index, "notes")[:300] or None,
            amount_cents=amount,
            paid_at=_date(_cell(row, index, "paid_at")),
        ))
    if not result.members and not result.errors:
        raise CsvFormatError("El archivo no contiene filas de socios")
    return result
