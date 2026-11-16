"""gyms.plan_tier admite 'solo' (plan para entrenadores personales)

Revision ID: 0021
Revises: 0020
Create Date: 2026-11-16 21:00:00.000000
"""
from alembic import op

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None

OLD = "plan_tier IN ('free', 'pro', 'elite', 'personal')"
NEW = "plan_tier IN ('free', 'solo', 'pro', 'elite', 'personal')"


def upgrade() -> None:
    op.drop_constraint("ck_gyms_plan_tier", "gyms", type_="check")
    op.create_check_constraint("ck_gyms_plan_tier", "gyms", NEW)


def downgrade() -> None:
    op.execute("UPDATE gyms SET plan_tier = 'free' WHERE plan_tier = 'solo'")
    op.drop_constraint("ck_gyms_plan_tier", "gyms", type_="check")
    op.create_check_constraint("ck_gyms_plan_tier", "gyms", OLD)
