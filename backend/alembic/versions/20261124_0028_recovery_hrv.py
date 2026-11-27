"""recovery_checkins.hrv_ms: la HRV importada entra en la puntuación de recuperación

Revision ID: 0028
Revises: 0027
Create Date: 2026-11-24 14:00:00.000000
"""
import sqlalchemy as sa

from alembic import op

revision = "0028"
down_revision = "0027"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("recovery_checkins", sa.Column("hrv_ms", sa.SmallInteger()))


def downgrade() -> None:
    op.drop_column("recovery_checkins", "hrv_ms")
