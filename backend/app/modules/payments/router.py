import uuid
from datetime import UTC, date, datetime, time, timedelta

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import HTMLResponse
from sqlalchemy import extract, func, select
from sqlalchemy.exc import IntegrityError

from app.core import audit
from app.core.config import get_settings
from app.core.deps import CurrentUser, DbSession, require
from app.core.permissions import Permission, Role
from app.core.tenancy import GymId, get_in_gym, get_scoped, member_of
from app.models import Gym, Invoice, Member, Membership, Payment, User
from app.modules.checkout.providers import CheckoutProvider, get_provider
from app.modules.payments.invoice_render import build_invoice_detail, render_invoice_html
from app.modules.payments.schemas import (
    InvoiceDetailOut,
    InvoiceIn,
    InvoiceOut,
    PaymentCreate,
    PaymentOut,
    RefundIn,
    RevenueOut,
)

router = APIRouter(tags=["payments"])


@router.post("/payments", response_model=PaymentOut, status_code=201)
def create_payment(body: PaymentCreate, db: DbSession, gym_id: GymId,
                   actor: User = Depends(require(Permission.PAYMENTS_MANAGE))) -> Payment:
    member = get_in_gym(db, Member, body.member_id, gym_id, "Socio")
    ms = None
    if body.membership_id:
        ms = get_in_gym(db, Membership, body.membership_id, gym_id, "Membresía")
        if ms.member_id != member.id:
            raise HTTPException(422, "La membresía no pertenece a ese socio")
    amount = body.amount_cents or (ms.price_cents if ms else None)
    if not amount or amount <= 0:
        raise HTTPException(422, "Indica amount_cents o una membresía con precio")
    currency = ms.currency if ms else db.get(Gym, gym_id).currency
    p = Payment(gym_id=gym_id, member_id=member.id, membership_id=ms.id if ms else None,
                amount_cents=amount, currency=currency, method=body.method,
                reference=body.reference, concept=body.concept)
    if body.mark_paid:
        p.status, p.paid_at = "paid", datetime.now(UTC)
    db.add(p)
    db.flush()
    audit.record(db, action="payment.create", entity_type="payment", entity_id=p.id,
                 actor_user_id=actor.id, gym_id=gym_id,
                 details={"amount_cents": amount, "status": p.status})
    db.commit()
    return p


@router.get("/payments", response_model=list[PaymentOut])
def list_payments(db: DbSession, gym_id: GymId, member_id: uuid.UUID | None = None,
                  status: str | None = None, limit: int = 100, offset: int = 0,
                  actor: User = Depends(require(Permission.PAYMENTS_READ))) -> list[Payment]:
    q = select(Payment).where(Payment.gym_id == gym_id)
    if member_id:
        q = q.where(Payment.member_id == member_id)
    if status:
        q = q.where(Payment.status == status)
    q = q.order_by(Payment.created_at.desc()).limit(max(1, min(limit, 200))).offset(max(0, offset))
    return list(db.scalars(q))


@router.get("/payments/{payment_id}", response_model=PaymentOut)
def get_payment(payment_id: uuid.UUID, db: DbSession,
                actor: User = Depends(require(Permission.PAYMENTS_READ))) -> Payment:
    return get_scoped(db, Payment, payment_id, actor, "Pago")


@router.post("/payments/{payment_id}/pay", response_model=PaymentOut)
def pay(payment_id: uuid.UUID, db: DbSession,
        actor: User = Depends(require(Permission.PAYMENTS_MANAGE))) -> Payment:
    p = get_scoped(db, Payment, payment_id, actor, "Pago")
    if p.status != "pending":
        raise HTTPException(409, "Solo se pueden cobrar pagos pendientes")
    p.status, p.paid_at = "paid", datetime.now(UTC)
    audit.record(db, action="payment.pay", entity_type="payment", entity_id=p.id,
                 actor_user_id=actor.id, gym_id=p.gym_id)
    db.commit()
    return p


@router.post("/payments/{payment_id}/refund", response_model=PaymentOut)
def refund(payment_id: uuid.UUID, db: DbSession, body: RefundIn | None = None,
           actor: User = Depends(require(Permission.PAYMENTS_MANAGE)),
           provider: CheckoutProvider = Depends(get_provider)) -> Payment:
    p = get_scoped(db, Payment, payment_id, actor, "Pago")
    if p.status != "paid":
        raise HTTPException(409, "Solo se pueden devolver pagos cobrados")
    remaining = p.amount_cents - p.refunded_cents
    amount = (body.amount_cents if body else None) or remaining
    if amount > remaining:
        raise HTTPException(422, f"Importe superior al restante devolvible ({remaining})")
    # Cobros hechos con Stripe: el reembolso se ordena a Stripe primero; si falla no se registra nada.
    if p.method == "card" and p.reference and p.reference.startswith(("pi_", "in_")) \
            and get_settings().payment_provider == "stripe":
        try:
            provider.refund(reference=p.reference, amount_cents=amount,
                            idempotency_key=f"trania-refund-{p.id}-{p.refunded_cents + amount}")
        except RuntimeError:
            raise HTTPException(502, "Stripe no pudo procesar el reembolso; no se ha registrado la devolución") from None
    p.refunded_cents += amount
    audit.record(db, action="payment.refund", entity_type="payment", entity_id=p.id,
                 actor_user_id=actor.id, gym_id=p.gym_id, details={"amount_cents": amount})
    db.commit()
    return p


@router.post("/payments/{payment_id}/invoice", response_model=InvoiceOut, status_code=201)
def issue_invoice(payment_id: uuid.UUID, db: DbSession, body: InvoiceIn | None = None,
                  actor: User = Depends(require(Permission.PAYMENTS_MANAGE))) -> Invoice:
    body = body or InvoiceIn()
    p = get_scoped(db, Payment, payment_id, actor, "Pago")
    if p.status != "paid":
        raise HTTPException(409, "Solo se factura un pago cobrado")
    if db.scalar(select(Invoice.id).where(Invoice.payment_id == p.id)):
        raise HTTPException(409, "El pago ya tiene factura")
    member = db.get(Member, p.member_id)
    now = datetime.now(UTC)
    for _ in range(3):  # reintento ante colisión de numeración concurrente
        seq = (db.scalar(select(func.count(Invoice.id)).where(
            Invoice.gym_id == p.gym_id, extract("year", Invoice.issued_at) == now.year)) or 0) + 1
        inv = Invoice(gym_id=p.gym_id, payment_id=p.id, number=f"{now.year}-{seq:06d}",
                      issued_at=now, total_cents=p.amount_cents, tax_rate_bp=body.tax_rate_bp,
                      customer_name=f"{member.first_name} {member.last_name}",
                      customer_tax_id=body.customer_tax_id)
        try:
            with db.begin_nested():
                db.add(inv)
                db.flush()
            break
        except IntegrityError:
            continue
    else:
        raise HTTPException(409, "No se pudo asignar número de factura; reintenta")
    audit.record(db, action="invoice.create", entity_type="invoice", entity_id=inv.id,
                 actor_user_id=actor.id, gym_id=p.gym_id, details={"number": inv.number})
    db.commit()
    return inv


@router.get("/invoices", response_model=list[InvoiceOut])
def list_invoices(db: DbSession, gym_id: GymId, limit: int = 100, offset: int = 0,
                  actor: User = Depends(require(Permission.PAYMENTS_READ))) -> list[Invoice]:
    q = select(Invoice).where(Invoice.gym_id == gym_id).order_by(Invoice.issued_at.desc())
    return list(db.scalars(q.limit(max(1, min(limit, 200))).offset(max(0, offset))))


def _can_view_invoice(db: DbSession, user: User, inv: Invoice) -> None:
    if user.role.name == Role.SUPERADMIN.value:
        return
    if user.role.name in (Role.ADMIN.value, Role.TRAINER.value):
        if user.gym_id != inv.gym_id:
            raise HTTPException(403, "Acceso no autorizado a este gimnasio")
        return
    if user.role.name == Role.MEMBER.value:
        m = member_of(db, user)
        payment = db.get(Payment, inv.payment_id)
        if not m or not payment or payment.member_id != m.id:
            raise HTTPException(403, "No puedes consultar una factura que no te pertenece")
        return
    raise HTTPException(403, "Sin permisos")


@router.get("/invoices/{invoice_id}", response_model=InvoiceDetailOut)
def get_invoice(invoice_id: uuid.UUID, db: DbSession, user: CurrentUser) -> InvoiceDetailOut:
    inv = db.get(Invoice, invoice_id)
    if not inv:
        raise HTTPException(404, "Factura no encontrada")
    _can_view_invoice(db, user, inv)
    return build_invoice_detail(db, inv)


@router.get("/invoices/{invoice_id}/render", response_class=HTMLResponse)
def render_invoice(invoice_id: uuid.UUID, db: DbSession, user: CurrentUser) -> HTMLResponse:
    inv = db.get(Invoice, invoice_id)
    if not inv:
        raise HTTPException(404, "Factura no encontrada")
    _can_view_invoice(db, user, inv)
    detail = build_invoice_detail(db, inv)
    return HTMLResponse(content=render_invoice_html(detail))


@router.get("/reports/revenue", response_model=RevenueOut)
def revenue(db: DbSession, gym_id: GymId, date_from: date | None = None, date_to: date | None = None,
            actor: User = Depends(require(Permission.REPORTS_READ))) -> RevenueOut:
    """Informe económico del periodo (por defecto, mes en curso)."""
    today = date.today()
    d_from = date_from or today.replace(day=1)
    d_to = date_to or today
    if d_to < d_from:
        raise HTTPException(422, "date_to anterior a date_from")
    start = datetime.combine(d_from, time.min, tzinfo=UTC)
    end = datetime.combine(d_to + timedelta(days=1), time.min, tzinfo=UTC)
    paid = Payment.status == "paid"
    rows = db.execute(
        select(Payment.method, func.sum(Payment.amount_cents), func.sum(Payment.refunded_cents),
               func.count(Payment.id))
        .where(Payment.gym_id == gym_id, paid, Payment.paid_at >= start, Payment.paid_at < end)
        .group_by(Payment.method)
    ).all()
    pending = db.scalar(select(func.coalesce(func.sum(Payment.amount_cents), 0)).where(
        Payment.gym_id == gym_id, Payment.status == "pending")) or 0
    total = sum(r[1] for r in rows)
    refunded = sum(r[2] for r in rows)
    return RevenueOut(
        date_from=d_from.isoformat(), date_to=d_to.isoformat(), paid_cents=int(total),
        refunded_cents=int(refunded), net_cents=int(total - refunded), pending_cents=int(pending),
        by_method={r[0]: int(r[1] - r[2]) for r in rows}, payments_count=sum(r[3] for r in rows),
    )
