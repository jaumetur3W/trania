"""Ilustraciones e instrucciones de los ejercicios del catálogo (RepDB)

Revision ID: 0033
Revises: 0032
Create Date: 2026-12-11 12:00:00.000000
"""
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0033"
down_revision = "0032"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("exercises", sa.Column("repdb_id", sa.String(80), nullable=True))
    op.add_column("exercises", sa.Column("image_poses", postgresql.ARRAY(sa.String(10)), nullable=False, server_default=sa.text("'{}'")))
    op.add_column("exercises", sa.Column("instructions", postgresql.ARRAY(sa.Text()), nullable=False, server_default=sa.text("'{}'")))
    op.add_column("exercises", sa.Column("tips", postgresql.ARRAY(sa.Text()), nullable=False, server_default=sa.text("'{}'")))


def downgrade() -> None:
    for col in ("tips", "instructions", "image_poses", "repdb_id"):
        op.drop_column("exercises", col)
