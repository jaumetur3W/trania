"""Día de la semana de cada sesión de una rutina

Revision ID: 0024
Revises: 0023
Create Date: 2026-11-26 10:00:00.000000
"""
import sqlalchemy as sa

from alembic import op

revision = "0024"
down_revision = "0023"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 0 = lunes … 6 = domingo; NULL = sin día fijo (rutinas anteriores: el cliente rota por orden)
    op.add_column("workout_sessions", sa.Column("weekday", sa.SmallInteger(), nullable=True))
    op.create_check_constraint(op.f("ck_workout_sessions_weekday_valid"), "workout_sessions",
                               "weekday IS NULL OR weekday BETWEEN 0 AND 6")


def downgrade() -> None:
    op.drop_constraint(op.f("ck_workout_sessions_weekday_valid"), "workout_sessions", type_="check")
    op.drop_column("workout_sessions", "weekday")
