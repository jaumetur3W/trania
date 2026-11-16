import hashlib
import uuid
from datetime import UTC, datetime, time

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.core import audit
from app.core.deps import DbSession, require
from app.core.permissions import Permission
from app.core.tenancy import GymId, get_in_gym
from app.models import BankTransaction, Payment, User
from app.modules.reconciliation.parser import parse_bank_csv

router = APIRouter(prefix="/payments/reconciliation", tags=["payments"])


class ImportIn(BaseModel):
    csv: str = Field(..., min_length=1, max_length=2_000_000)


class ImportOut(BaseModel):
    imported: int
    duplicated: int
    debits_skipped: int
    matched: int


class BankTxnOut(BaseModel):
    id: uuid.UUID
    txn_date: str
    amount_cents: int
    concept: str | None
    reference: str | None
    matched_payment_id: uuid.UUID | None


class ManualMatchIn(BaseModel):
    payment_id: uuid.UUID


def _key(txn_date, amount: int, concept: str | None, reference: str | None) -> str:
    raw = f"{txn_date.isoformat()}|{amount}|{(concept or '').strip().lower()}|{(reference or '').strip().lower()}"
    return hashlib.sha256(raw.encode()).hexdigest()


def _match_pending(db, gym_id: uuid.UUID, actor: User) -> int:
    """Casa abonos sin conciliar con pagos pendientes de transferencia/otro por importe, y por referencia
    si el pago la tiene. Si un importe admite varios candidatos sin referencia, no casa (ambiguo)."""
    txns = db.scalars(select(BankTransaction).where(
        BankTransaction.gym_id == gym_id, BankTransaction.matched_payment_id.is_(None))).all()
    if not txns:
        return 0
    pending = db.scalars(select(Payment).where(
        Payment.gym_id == gym_id, Payment.status == "pending", Payment.method.in_(("transfer", "other")))).all()
    by_amount: dict[int, list[Payment]] = {}
    for p in pending:
        by_amount.setdefault(p.amount_cents, []).append(p)
    matched = 0
    for t in txns:
        cands = by_amount.get(t.amount_cents, [])
        if not cands:
            continue
        haystack = f"{t.reference or ''} {t.concept or ''}".lower()
        pick = next((p for p in cands if p.reference and p.reference.lower() in haystack), None)
        if pick is None and len(cands) == 1 and not cands[0].reference:
            pick = cands[0]
        if pick is None:
            continue
        cands.remove(pick)
        pick.status = "paid"
        pick.paid_at = datetime.combine(t.txn_date, time(12, 0), tzinfo=UTC)
        t.matched_payment_id = pick.id
        audit.record(db, action="payment.reconcile", entity_type="payment", entity_id=pick.id,
                     actor_user_id=actor.id, gym_id=gym_id,
                     details={"bank_transaction_id": str(t.id), "amount_cents": t.amount_cents})
        matched += 1
    return matched


@router.post("/import", response_model=ImportOut, status_code=201)
def import_statement(body: ImportIn, db: DbSession, gym_id: GymId,
                     actor: User = Depends(require(Permission.PAYMENTS_MANAGE))) -> ImportOut:
    try:
        rows, debits = parse_bank_csv(body.csv)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    existing = set(db.scalars(select(BankTransaction.dedupe_key).where(BankTransaction.gym_id == gym_id)).all())
    imported = duplicated = 0
    for r in rows:
        k = _key(r.txn_date, r.amount_cents, r.concept, r.reference)
        if k in existing:
            duplicated += 1
            continue
        existing.add(k)
        db.add(BankTransaction(gym_id=gym_id, txn_date=r.txn_date, amount_cents=r.amount_cents,
                               concept=r.concept, reference=r.reference, dedupe_key=k))
        imported += 1
    db.flush()
    matched = _match_pending(db, gym_id, actor)
    audit.record(db, action="payment.bank_import", entity_type="bank_transaction", entity_id=None,
                 actor_user_id=actor.id, gym_id=gym_id,
                 details={"imported": imported, "duplicated": duplicated, "matched": matched})
    db.commit()
    return ImportOut(imported=imported, duplicated=duplicated, debits_skipped=debits, matched=matched)


@router.get("", response_model=list[BankTxnOut])
def list_transactions(db: DbSession, gym_id: GymId, unmatched_only: bool = False, limit: int = 200,
                      actor: User = Depends(require(Permission.PAYMENTS_READ))) -> list[BankTxnOut]:
    q = select(BankTransaction).where(BankTransaction.gym_id == gym_id)
    if unmatched_only:
        q = q.where(BankTransaction.matched_payment_id.is_(None))
    rows = db.scalars(q.order_by(BankTransaction.txn_date.desc()).limit(min(limit, 500))).all()
    return [BankTxnOut(id=t.id, txn_date=t.txn_date.isoformat(), amount_cents=t.amount_cents, concept=t.concept,
                       reference=t.reference, matched_payment_id=t.matched_payment_id) for t in rows]


@router.post("/{txn_id}/match", response_model=BankTxnOut)
def manual_match(txn_id: uuid.UUID, body: ManualMatchIn, db: DbSession, gym_id: GymId,
                 actor: User = Depends(require(Permission.PAYMENTS_MANAGE))) -> BankTxnOut:
    t = get_in_gym(db, BankTransaction, txn_id, gym_id, "Movimiento")
    p = get_in_gym(db, Payment, body.payment_id, gym_id, "Pago")
    if t.matched_payment_id is not None:
        raise HTTPException(409, "El movimiento ya está conciliado")
    if p.status != "pending":
        raise HTTPException(422, "Solo se concilian pagos pendientes")
    if p.amount_cents != t.amount_cents:
        raise HTTPException(422, "El importe del movimiento no coincide con el del pago")
    p.status = "paid"
    p.paid_at = datetime.combine(t.txn_date, time(12, 0), tzinfo=UTC)
    t.matched_payment_id = p.id
    audit.record(db, action="payment.reconcile", entity_type="payment", entity_id=p.id,
                 actor_user_id=actor.id, gym_id=gym_id,
                 details={"bank_transaction_id": str(t.id), "manual": True})
    db.commit()
    return BankTxnOut(id=t.id, txn_date=t.txn_date.isoformat(), amount_cents=t.amount_cents, concept=t.concept,
                      reference=t.reference, matched_payment_id=t.matched_payment_id)
