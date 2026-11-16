"""gyms.online_payments_enabled: el administrador decide si los socios pueden pagar online (Stripe)

Por defecto desactivado: ningún gimnasio cobra online sin que su administrador lo active.

Revision ID: 0022
Revises: 0021
Create Date: 2026-11-16 22:00:00.000000
"""
import sqlalchemy as sa

from alembic import op

revision = "0022"
down_revision = "0021"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("gyms", sa.Column("online_payments_enabled", sa.Boolean(), server_default=sa.text("false"),
                                    nullable=False))


def downgrade() -> None:
    op.drop_column("gyms", "online_payments_enabled")
