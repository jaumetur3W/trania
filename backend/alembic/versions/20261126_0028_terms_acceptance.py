"""Aceptación de los términos y la política de privacidad (fecha y versión)

Revision ID: 0028
Revises: 0027
Create Date: 2026-11-26 14:00:00.000000
"""
import sqlalchemy as sa

from alembic import op

revision = "0028"
down_revision = "0027"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # NULL = cuenta anterior a esta función (se les pedirá aceptar en el siguiente cambio de versión de los textos)
    op.add_column("users", sa.Column("terms_accepted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("terms_version", sa.String(length=20), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "terms_version")
    op.drop_column("users", "terms_accepted_at")
