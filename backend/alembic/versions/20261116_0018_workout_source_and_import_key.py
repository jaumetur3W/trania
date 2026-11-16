"""workout_logs.source (app/free/import) y external_key para importación idempotente

Revision ID: 0018
Revises: 0017
Create Date: 2026-11-16 12:00:00.000000
"""
import sqlalchemy as sa

from alembic import op

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("workout_logs", sa.Column("source", sa.String(length=10), server_default="app", nullable=False))
    op.add_column("workout_logs", sa.Column("external_key", sa.String(length=64), nullable=True))
    op.create_check_constraint("ck_workout_logs_source_valid", "workout_logs", "source IN ('app','free','import')")
    op.create_index(
        "uq_workout_logs_external_key", "workout_logs", ["member_id", "external_key"], unique=True,
        postgresql_where=sa.text("external_key IS NOT NULL"),
    )
    # Las sesiones ya existentes sin plan (si las hubiera) no se reclasifican: 'app' es el valor por defecto.


def downgrade() -> None:
    op.drop_index("uq_workout_logs_external_key", table_name="workout_logs")
    op.drop_constraint("ck_workout_logs_source_valid", "workout_logs", type_="check")
    op.drop_column("workout_logs", "external_key")
    op.drop_column("workout_logs", "source")
