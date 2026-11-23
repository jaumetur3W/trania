"""checkout_sessions: compras recurrentes (Stripe Subscriptions)

Revision ID: 0023
Revises: 0022
Create Date: 2026-11-23 10:00:00.000000
"""
import sqlalchemy as sa

from alembic import op

revision = "0023"
down_revision = "0022"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("checkout_sessions", sa.Column("recurring", sa.Boolean(), server_default=sa.text("false"), nullable=False))
    op.add_column("checkout_sessions", sa.Column("provider_subscription_id", sa.String(255)))
    op.create_index("ix_checkout_sessions_provider_subscription_id", "checkout_sessions", ["provider_subscription_id"])


def downgrade() -> None:
    op.drop_index("ix_checkout_sessions_provider_subscription_id", table_name="checkout_sessions")
    op.drop_column("checkout_sessions", "provider_subscription_id")
    op.drop_column("checkout_sessions", "recurring")
