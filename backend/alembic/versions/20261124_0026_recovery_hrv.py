"""recovery_checkins.hrv_ms: la HRV importada entra en la puntuación de recuperación

Revision ID: 0026
Revises: 0025
Create Date: 2026-11-24 14:00:00.000000
"""
import sqlalchemy as sa

from alembic import op

revision = "0026"
down_revision = "0025"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("recovery_checkins", sa.Column("hrv_ms", sa.SmallInteger()))


def downgrade() -> None:
    op.drop_column("recovery_checkins", "hrv_ms")
