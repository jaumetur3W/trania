"""ensure unique normalized gym, room, and equipment names

Revision ID: 0010
Revises: 0009
Create Date: 2026-11-10 14:36:00.000000
"""
from alembic import op
import sqlalchemy as sa


revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_constraint("uq_rooms_gym_name", "rooms", type_="unique")
    op.create_index(
        "uq_gyms_name_normalized",
        "gyms",
        [sa.text("lower(btrim(name))")],
        unique=True,
    )
    op.create_index(
        "uq_rooms_gym_name_normalized",
        "rooms",
        ["gym_id", sa.text("lower(btrim(name))")],
        unique=True,
    )
    op.create_index(
        "uq_equipment_gym_name_normalized",
        "equipment",
        ["gym_id", sa.text("lower(btrim(name))")],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index("uq_equipment_gym_name_normalized", table_name="equipment")
    op.drop_index("uq_rooms_gym_name_normalized", table_name="rooms")
    op.drop_index("uq_gyms_name_normalized", table_name="gyms")
    op.create_unique_constraint("uq_rooms_gym_name", "rooms", ["gym_id", "name"])
