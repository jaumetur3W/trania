"""Ejercicios propios de un socio, pendientes de revisión para el catálogo global

Revision ID: 0031
Revises: 0030
Create Date: 2026-11-30 12:00:00.000000
"""
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0031"
down_revision = "0030"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("exercises", sa.Column("owner_member_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("exercises", sa.Column("review_status", sa.String(10), nullable=True))
    # CASCADE y no SET NULL: sin dueño, un ejercicio privado pasaría a verlo todo el gimnasio
    op.create_foreign_key(op.f("fk_exercises_owner_member_id_members"), "exercises", "members",
                          ["owner_member_id"], ["id"], ondelete="CASCADE")
    op.create_index(op.f("ix_exercises_owner_member_id"), "exercises", ["owner_member_id"])
    op.create_check_constraint(op.f("ck_exercises_review_status_valid"), "exercises",
                               "review_status IN ('pending','approved','rejected')")


def downgrade() -> None:
    # Sin la columna del dueño los ejercicios privados quedarían visibles para todo el gimnasio: se desactivan
    op.execute("UPDATE exercises SET is_active = false WHERE owner_member_id IS NOT NULL")
    op.drop_constraint(op.f("ck_exercises_review_status_valid"), "exercises", type_="check")
    op.drop_index(op.f("ix_exercises_owner_member_id"), table_name="exercises")
    op.drop_constraint(op.f("fk_exercises_owner_member_id_members"), "exercises", type_="foreignkey")
    op.drop_column("exercises", "review_status")
    op.drop_column("exercises", "owner_member_id")
