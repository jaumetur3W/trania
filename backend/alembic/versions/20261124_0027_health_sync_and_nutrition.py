"""health sync (HealthKit / Health Connect), consents and nutrition targets

Revision ID: 0027
Revises: 0026
Create Date: 2026-11-24 12:00:00.000000
"""
import sqlalchemy as sa

from alembic import op

revision = "0027"
down_revision = "0026"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "health_samples",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("gym_id", sa.Uuid(), sa.ForeignKey("gyms.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("member_id", sa.Uuid(), sa.ForeignKey("members.id", ondelete="CASCADE"), nullable=False),
        sa.Column("kind", sa.String(30), nullable=False),
        sa.Column("sampled_on", sa.Date(), nullable=False),
        sa.Column("value", sa.Numeric(10, 2), nullable=False),
        sa.Column("source", sa.String(20), nullable=False),
        sa.Column("device", sa.String(80)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("source IN ('healthkit','health_connect','csv')", name="ck_health_samples_source_valid"),
    )
    op.create_index("ix_health_samples_gym_id", "health_samples", ["gym_id"])
    op.create_index("ix_health_samples_member_id", "health_samples", ["member_id"])
    op.create_index("uq_health_samples_member_kind_day_source", "health_samples",
                    ["member_id", "kind", "sampled_on", "source"], unique=True)
    op.create_table(
        "health_sync_consents",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("gym_id", sa.Uuid(), sa.ForeignKey("gyms.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("member_id", sa.Uuid(), sa.ForeignKey("members.id", ondelete="CASCADE"), nullable=False),
        sa.Column("category", sa.String(15), nullable=False),
        sa.Column("granted_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("category IN ('body','recovery','activity','nutrition')", name="ck_health_sync_consents_category_valid"),
    )
    op.create_index("ix_health_sync_consents_gym_id", "health_sync_consents", ["gym_id"])
    op.create_index("uq_health_sync_consents_member_category", "health_sync_consents", ["member_id", "category"], unique=True)
    op.create_table(
        "nutrition_targets",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("gym_id", sa.Uuid(), sa.ForeignKey("gyms.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("member_id", sa.Uuid(), sa.ForeignKey("members.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("calories", sa.Integer()),
        sa.Column("protein_g", sa.Integer()),
        sa.Column("carbs_g", sa.Integer()),
        sa.Column("fat_g", sa.Integer()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    )
    op.create_index("ix_nutrition_targets_gym_id", "nutrition_targets", ["gym_id"])


def downgrade() -> None:
    op.drop_table("nutrition_targets")
    op.drop_table("health_sync_consents")
    op.drop_table("health_samples")
