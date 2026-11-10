"""gym saas subscriptions and invoices

Revision ID: 0015
Revises: 0014
Create Date: 2026-11-10 23:25:00.000000
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Ampliar campos en la tabla gyms para gestión completa de suscripción SaaS
    op.add_column("gyms", sa.Column("plan_status", sa.String(length=20), server_default="active", nullable=False))
    op.add_column("gyms", sa.Column("plan_started_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("gyms", sa.Column("plan_price_cents", sa.Integer(), server_default="0", nullable=False))
    op.add_column("gyms", sa.Column("plan_cancel_at_period_end", sa.Boolean(), server_default=sa.text("false"), nullable=False))
    op.add_column("gyms", sa.Column("plan_pending_downgrade", sa.String(length=20), nullable=True))
    op.add_column("gyms", sa.Column("stripe_subscription_id", sa.String(length=255), nullable=True))
    op.add_column("gyms", sa.Column("stripe_customer_id", sa.String(length=255), nullable=True))

    # 2. Tabla para facturas y pagos SaaS de gimnasios a TranIA
    op.create_table(
        "gym_saas_invoices",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("gym_id", sa.UUID(), nullable=False),
        sa.Column("number", sa.String(length=30), nullable=False),
        sa.Column("plan_tier", sa.String(length=20), nullable=False),
        sa.Column("amount_cents", sa.Integer(), nullable=False),
        sa.Column("currency", sa.String(length=3), server_default="EUR", nullable=False),
        sa.Column("status", sa.String(length=20), server_default="paid", nullable=False),
        sa.Column("payment_method", sa.String(length=30), server_default="card", nullable=False),
        sa.Column("reference", sa.String(length=255), nullable=True),
        sa.Column("period_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("period_end", sa.DateTime(timezone=True), nullable=False),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["gym_id"], ["gyms.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_gym_saas_invoices_gym_created", "gym_saas_invoices", ["gym_id", "created_at"])

    # 3. Tabla para historial de cambios de plan SaaS
    op.create_table(
        "gym_plan_histories",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("gym_id", sa.UUID(), nullable=False),
        sa.Column("from_tier", sa.String(length=20), nullable=False),
        sa.Column("to_tier", sa.String(length=20), nullable=False),
        sa.Column("changed_by_user_id", sa.UUID(), nullable=True),
        sa.Column("reason", sa.String(length=50), nullable=False),
        sa.Column("notes", sa.String(length=500), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["changed_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["gym_id"], ["gyms.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_gym_plan_histories_gym_created", "gym_plan_histories", ["gym_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_gym_plan_histories_gym_created", table_name="gym_plan_histories")
    op.drop_table("gym_plan_histories")

    op.drop_index("ix_gym_saas_invoices_gym_created", table_name="gym_saas_invoices")
    op.drop_table("gym_saas_invoices")

    op.drop_column("gyms", "stripe_customer_id")
    op.drop_column("gyms", "stripe_subscription_id")
    op.drop_column("gyms", "plan_pending_downgrade")
    op.drop_column("gyms", "plan_cancel_at_period_end")
    op.drop_column("gyms", "plan_price_cents")
    op.drop_column("gyms", "plan_started_at")
    op.drop_column("gyms", "plan_status")
