"""Contador diario anónimo de visitas a la web

Revision ID: 0030
Revises: 0029
Create Date: 2026-11-27 12:00:00.000000
"""
import sqlalchemy as sa

from alembic import op

revision = "0030"
down_revision = "0029"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Un entero por día: sin IP, sin navegador, sin identificadores
    op.create_table(
        "site_visits",
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("views", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.PrimaryKeyConstraint("day", name=op.f("pk_site_visits")),
    )


def downgrade() -> None:
    op.drop_table("site_visits")
