"""Marca y enlace de información (QR del fabricante) de los equipos

Revision ID: 0034
Revises: 0033
Create Date: 2026-12-11 18:00:00.000000
"""
import sqlalchemy as sa

from alembic import op

revision = "0034"
down_revision = "0033"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("equipment", sa.Column("brand", sa.String(80), nullable=True))
    op.add_column("equipment", sa.Column("info_url", sa.String(500), nullable=True))


def downgrade() -> None:
    op.drop_column("equipment", "info_url")
    op.drop_column("equipment", "brand")
