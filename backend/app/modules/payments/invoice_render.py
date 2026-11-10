"""Generador de factura fiscal oficial imprimible / PDF (TranIA Billing).

Cumple con los requisitos legales de facturación (RD 1619/2012):
- Número correlativo de serie y fecha de expedición.
- Identificación fiscal del emisor (gimnasio: denominación social, NIF/CIF, domicilio).
- Identificación del destinatario (socio: nombre, NIF si disponible).
- Desglose de base imponible, tipo impositivo (% IVA) y cuota tributaria.
- Importe total contraprestación y divisa.
- Estilos CSS aptos para impresión estándar A4 / Guardar como PDF (window.print()).
"""

from __future__ import annotations

import html
from typing import TYPE_CHECKING

from app.modules.payments.schemas import InvoiceDetailOut

if TYPE_CHECKING:
    from app.models import Invoice


def build_invoice_detail(db, inv: Invoice) -> InvoiceDetailOut:
    """Construye el DTO enriquecido para una factura, con desglose impositivo y datos fiscales."""
    from app.models import Gym, Member, Payment

    gym = db.get(Gym, inv.gym_id)
    payment = db.get(Payment, inv.payment_id)
    member = db.get(Member, payment.member_id) if payment else None

    tax_bp = inv.tax_rate_bp
    if tax_bp > 0:
        subtotal_cents = round(inv.total_cents / (1 + tax_bp / 10000))
        tax_cents = inv.total_cents - subtotal_cents
    else:
        subtotal_cents = inv.total_cents
        tax_cents = 0

    return InvoiceDetailOut(
        id=inv.id,
        gym_id=inv.gym_id,
        gym_name=gym.name if gym else "Gimnasio",
        gym_legal_name=gym.legal_name if gym else None,
        gym_tax_id=gym.tax_id if gym else None,
        gym_address=gym.address if gym else None,
        gym_city=gym.city if gym else None,
        gym_country=gym.country if gym else None,
        gym_email=gym.email if gym else None,
        gym_phone=gym.phone if gym else None,
        payment_id=inv.payment_id,
        number=inv.number,
        issued_at=inv.issued_at,
        customer_name=inv.customer_name,
        customer_tax_id=inv.customer_tax_id,
        customer_email=member.email if member else None,
        concept=payment.concept if payment and payment.concept else "Servicios de gimnasio / Cuota",
        currency=payment.currency if payment else (gym.currency if gym else "EUR"),
        subtotal_cents=subtotal_cents,
        tax_rate_bp=tax_bp,
        tax_cents=tax_cents,
        total_cents=inv.total_cents,
        payment_method=payment.method if payment else "card",
        paid_at=payment.paid_at if payment else None,
    )


def render_invoice_html(inv: InvoiceDetailOut) -> str:
    """Genera un documento HTML autónomo y elegante optimizado para pantalla e impresión a PDF."""
    subtotal_eur = f"{inv.subtotal_cents / 100:.2f} {inv.currency}"
    tax_eur = f"{inv.tax_cents / 100:.2f} {inv.currency}"
    total_eur = f"{inv.total_cents / 100:.2f} {inv.currency}"
    tax_pct = f"{inv.tax_rate_bp / 100:.1f}%".rstrip("0").rstrip(".") + "%" if inv.tax_rate_bp else "0%"
    date_str = inv.issued_at.strftime("%d/%m/%Y")
    
    gym_title = html.escape(inv.gym_legal_name or inv.gym_name)
    gym_tax = html.escape(inv.gym_tax_id or "NIF no indicado")
    gym_addr_parts = [p for p in (inv.gym_address, inv.gym_city, inv.gym_country) if p]
    gym_addr = html.escape(", ".join(gym_addr_parts)) if gym_addr_parts else "España"
    gym_contact = html.escape(" · ".join([p for p in (inv.gym_email, inv.gym_phone) if p]))
    
    cust_name = html.escape(inv.customer_name)
    cust_tax = html.escape(inv.customer_tax_id or "Consumidor final")
    cust_email = html.escape(inv.customer_email or "")
    concept = html.escape(inv.concept)
    method_name = {
        "card": "Tarjeta de crédito/débito",
        "cash": "Efectivo",
        "transfer": "Transferencia bancaria",
        "other": "Otro medio de pago",
    }.get(inv.payment_method, inv.payment_method)

    return f"""<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Factura {inv.number} · {gym_title}</title>
  <style>
    :root {{
      --primary: #0284c7;
      --text: #0f172a;
      --muted: #64748b;
      --border: #e2e8f0;
      --surface: #ffffff;
      --surface-subtle: #f8fafc;
    }}
    * {{
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }}
    body {{
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: var(--text);
      background: #f1f5f9;
      padding: 24px 16px;
      line-height: 1.5;
    }}
    .invoice-toolbar {{
      max-width: 800px;
      margin: 0 auto 16px auto;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }}
    .btn {{
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 16px;
      border-radius: 6px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      border: 1px solid transparent;
      text-decoration: none;
    }}
    .btn-primary {{
      background: #0284c7;
      color: #ffffff;
    }}
    .btn-primary:hover {{
      background: #0369a1;
    }}
    .btn-secondary {{
      background: #ffffff;
      color: var(--text);
      border-color: var(--border);
    }}
    .invoice-card {{
      max-width: 800px;
      margin: 0 auto;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 48px;
      box-shadow: 0 4px 16px rgba(0,0,0,0.04);
    }}
    .header {{
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid var(--border);
      padding-bottom: 24px;
      margin-bottom: 32px;
    }}
    .logo-brand {{
      font-size: 24px;
      font-weight: 800;
      letter-spacing: -0.03em;
      color: #0f172a;
    }}
    .logo-brand span {{
      color: var(--primary);
    }}
    .gym-legal {{
      font-size: 13px;
      color: var(--muted);
      margin-top: 6px;
      line-height: 1.4;
    }}
    .invoice-meta {{
      text-align: right;
    }}
    .invoice-meta h1 {{
      font-size: 22px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text);
    }}
    .invoice-meta .num {{
      font-size: 16px;
      font-weight: 700;
      color: var(--primary);
      margin-top: 4px;
    }}
    .invoice-meta .date {{
      font-size: 13px;
      color: var(--muted);
      margin-top: 4px;
    }}
    .parties {{
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 32px;
      margin-bottom: 32px;
      padding: 16px;
      background: var(--surface-subtle);
      border-radius: 8px;
    }}
    .party-title {{
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--muted);
      margin-bottom: 6px;
    }}
    .party-name {{
      font-size: 15px;
      font-weight: 700;
    }}
    .party-sub {{
      font-size: 13px;
      color: var(--muted);
      margin-top: 2px;
    }}
    table.items {{
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 32px;
    }}
    table.items th {{
      text-align: left;
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
      padding: 12px 16px;
      border-bottom: 1px solid var(--border);
    }}
    table.items td {{
      padding: 16px;
      border-bottom: 1px solid var(--border);
      font-size: 14px;
    }}
    table.items th.num, table.items td.num {{
      text-align: right;
    }}
    .totals {{
      display: flex;
      justify-content: flex-end;
      margin-bottom: 36px;
    }}
    .totals-box {{
      width: 320px;
    }}
    .totals-row {{
      display: flex;
      justify-content: space-between;
      padding: 8px 0;
      font-size: 14px;
      color: var(--muted);
    }}
    .totals-row.strong {{
      font-size: 18px;
      font-weight: 800;
      color: var(--text);
      border-top: 2px solid var(--border);
      margin-top: 8px;
      padding-top: 12px;
    }}
    .totals-row.strong .total-val {{
      color: var(--primary);
    }}
    .footer {{
      border-top: 1px dashed var(--border);
      padding-top: 20px;
      font-size: 12px;
      color: var(--muted);
      display: flex;
      justify-content: space-between;
      align-items: center;
    }}
    .badge-paid {{
      display: inline-block;
      padding: 3px 8px;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #166534;
      background: #dcfce7;
      border-radius: 4px;
    }}

    @media print {{
      body {{
        background: #ffffff;
        padding: 0;
      }}
      .no-print {{
        display: none !important;
      }}
      .invoice-card {{
        border: none;
        padding: 0;
        box-shadow: none;
        max-width: 100%;
      }}
      @page {{
        size: A4;
        margin: 20mm;
      }}
    }}
  </style>
</head>
<body>
  <div class="invoice-toolbar no-print">
    <a href="javascript:history.back()" class="btn btn-secondary">← Volver</a>
    <button onclick="window.print()" class="btn btn-primary">
      <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4H7v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"></path></svg>
      Imprimir / Guardar en PDF
    </button>
  </div>

  <div class="invoice-card">
    <div class="header">
      <div>
        <div class="logo-brand">{gym_title}</div>
        <div class="gym-legal">
          <div><strong>NIF/CIF:</strong> {gym_tax}</div>
          <div>{gym_addr}</div>
          {f"<div>{gym_contact}</div>" if gym_contact else ""}
        </div>
      </div>
      <div class="invoice-meta">
        <h1>Factura</h1>
        <div class="num">Nº {inv.number}</div>
        <div class="date">Fecha emisión: {date_str}</div>
        <div style="margin-top: 6px;"><span class="badge-paid">Pagada · {method_name}</span></div>
      </div>
    </div>

    <div class="parties">
      <div>
        <div class="party-title">Emisor</div>
        <div class="party-name">{gym_title}</div>
        <div class="party-sub">NIF/CIF: {gym_tax}</div>
        <div class="party-sub">{gym_addr}</div>
      </div>
      <div>
        <div class="party-title">Cliente / Destinatario</div>
        <div class="party-name">{cust_name}</div>
        <div class="party-sub">NIF/DNI: {cust_tax}</div>
        {f'<div class="party-sub">{cust_email}</div>' if cust_email else ""}
      </div>
    </div>

    <table class="items">
      <thead>
        <tr>
          <th>Descripción</th>
          <th class="num">Base imponible</th>
          <th class="num">IVA</th>
          <th class="num">Cuota IVA</th>
          <th class="num">Total</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <strong>{concept}</strong>
            <div style="font-size: 12px; color: var(--muted); margin-top: 2px;">Servicio de acceso y entrenamiento en instalaciones deportivas</div>
          </td>
          <td class="num">{subtotal_eur}</td>
          <td class="num">{tax_pct}</td>
          <td class="num">{tax_eur}</td>
          <td class="num"><strong>{total_eur}</strong></td>
        </tr>
      </tbody>
    </table>

    <div class="totals">
      <div class="totals-box">
        <div class="totals-row">
          <span>Base imponible:</span>
          <span>{subtotal_eur}</span>
        </div>
        <div class="totals-row">
          <span>IVA ({tax_pct}):</span>
          <span>{tax_eur}</span>
        </div>
        <div class="totals-row strong">
          <span>Total Factura:</span>
          <span class="total-val">{total_eur}</span>
        </div>
      </div>
    </div>

    <div class="footer">
      <div>Documento fiscal expedido conforme al Real Decreto 1619/2012 de facturación.</div>
      <div style="font-weight: 600; color: var(--primary);">TranIA Software</div>
    </div>
  </div>
</body>
</html>
"""
