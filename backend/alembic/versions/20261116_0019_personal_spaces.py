"""gyms.kind (gym/personal) y plan 'personal': cuentas independientes sin gimnasio

Cada persona que entrena por su cuenta recibe un espacio personal (tenant kind='personal') con ella como único
socio: así se conserva el aislamiento por gym_id sin hacer nulable el esquema.

El downgrade NO borra datos: los espacios personales pasan a ser gimnasios 'free' corrientes.

Revision ID: 0019
Revises: 0018
Create Date: 2026-11-16 14:00:00.000000
"""
import sqlalchemy as sa

from alembic import op

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("gyms", sa.Column("kind", sa.String(length=10), server_default="gym", nullable=False))
    op.create_check_constraint("ck_gyms_kind", "gyms", "kind IN ('gym', 'personal')")
    op.drop_constraint("ck_gyms_plan_tier", "gyms", type_="check")
    op.create_check_constraint("ck_gyms_plan_tier", "gyms", "plan_tier IN ('free', 'pro', 'elite', 'personal')")


def downgrade() -> None:
    op.execute("UPDATE gyms SET plan_tier = 'free' WHERE plan_tier = 'personal'")
    op.drop_constraint("ck_gyms_plan_tier", "gyms", type_="check")
    op.create_check_constraint("ck_gyms_plan_tier", "gyms", "plan_tier IN ('free', 'pro', 'elite')")
    op.drop_constraint("ck_gyms_kind", "gyms", type_="check")
    op.drop_column("gyms", "kind")
