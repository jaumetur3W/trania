"""support membership cancellation at the end of the paid period

Revision ID: 0011
Revises: 0010
Create Date: 2026-11-10 14:45:00.000000
"""
from alembic import op
import sqlalchemy as sa


revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "memberships",
        sa.Column("cancel_at_period_end", sa.Boolean(), server_default=sa.false(), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("memberships", "cancel_at_period_end")
