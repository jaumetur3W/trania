"""bank_transactions: abonos importados de extracto para conciliar transferencias con pagos pendientes

Revision ID: 0020
Revises: 0019
Create Date: 2026-11-16 20:00:00.000000
"""
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "bank_transactions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("gym_id", postgresql.UUID(as_uuid=True),
                  sa.ForeignKey("gyms.id", ondelete="RESTRICT"), nullable=False, index=True),
        sa.Column("txn_date", sa.Date(), nullable=False),
        sa.Column("amount_cents", sa.BigInteger(), nullable=False),
        sa.Column("concept", sa.String(length=200)),
        sa.Column("reference", sa.String(length=100)),
        sa.Column("dedupe_key", sa.String(length=64), nullable=False),
        sa.Column("matched_payment_id", postgresql.UUID(as_uuid=True),
                  sa.ForeignKey("payments.id", ondelete="SET NULL"), unique=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("amount_cents > 0", name="ck_bank_transactions_amount_pos"),
        sa.UniqueConstraint("gym_id", "dedupe_key", name="uq_bank_txn_dedupe"),
    )


def downgrade() -> None:
    op.drop_table("bank_transactions")
