"""add employee work schedule and fine permissions

Revision ID: 0012
Revises: 0011
Create Date: 2026-11-10 17:15:00.000000
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "employees",
        sa.Column("work_schedule", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.add_column(
        "employees",
        sa.Column("fine_permissions", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("employees", "fine_permissions")
    op.drop_column("employees", "work_schedule")
