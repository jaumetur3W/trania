"""gym commercial plans

Revision ID: 0009
Revises: 0008
Create Date: 2026-11-10 10:50:00.000000
"""
from alembic import op
import sqlalchemy as sa


revision = '0009'
down_revision = '0008'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('gyms', sa.Column('plan_tier', sa.String(length=20), server_default='free', nullable=False))
    op.add_column('gyms', sa.Column('plan_expires_at', sa.DateTime(timezone=True), nullable=True))
    op.create_check_constraint('ck_gyms_plan_tier', 'gyms', "plan_tier IN ('free', 'pro', 'elite')")


def downgrade() -> None:
    op.drop_constraint('ck_gyms_plan_tier', 'gyms', type_='check')
    op.drop_column('gyms', 'plan_expires_at')
    op.drop_column('gyms', 'plan_tier')
