"""add brand system and persistent user sessions

Revision ID: 0014
Revises: 0013
Create Date: 2026-11-10 22:45:00.000000
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Tabla de White Label / Brand System por gimnasio
    op.create_table(
        "gym_brandings",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("gym_id", sa.UUID(), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=True),
        sa.Column("short_name", sa.String(length=50), nullable=True),
        sa.Column("logo_url", sa.String(length=255), nullable=True),
        sa.Column("logo_dark_url", sa.String(length=255), nullable=True),
        sa.Column("logo_light_url", sa.String(length=255), nullable=True),
        sa.Column("icon_url", sa.String(length=255), nullable=True),
        sa.Column("welcome_image_url", sa.String(length=255), nullable=True),
        sa.Column("welcome_title", sa.String(length=150), nullable=True),
        sa.Column("welcome_subtitle", sa.String(length=300), nullable=True),
        sa.Column("primary_color", sa.String(length=20), server_default="#B7F529", nullable=False),
        sa.Column("secondary_color", sa.String(length=20), server_default="#27B5E8", nullable=False),
        sa.Column("accent_color", sa.String(length=20), server_default="#B7F529", nullable=False),
        sa.Column("background_color", sa.String(length=20), server_default="#101418", nullable=False),
        sa.Column("surface_color", sa.String(length=20), server_default="#17232D", nullable=False),
        sa.Column("surface_raised_color", sa.String(length=20), server_default="#1E2D39", nullable=False),
        sa.Column("border_color", sa.String(length=20), server_default="#2A3A47", nullable=False),
        sa.Column("text_primary_color", sa.String(length=20), server_default="#F4F7F8", nullable=False),
        sa.Column("text_secondary_color", sa.String(length=20), server_default="#87939C", nullable=False),
        sa.Column("button_primary_color", sa.String(length=20), server_default="#B7F529", nullable=False),
        sa.Column("button_primary_text_color", sa.String(length=20), server_default="#101418", nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("extra_settings", postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'{}'::jsonb"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["gym_id"], ["gyms.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("uq_gym_brandings_gym_id", "gym_brandings", ["gym_id"], unique=True)

    # 2. Tabla de sesiones persistentes de usuario (Refresh tokens seguros hasta 365 días)
    op.create_table(
        "user_sessions",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("refresh_token_hash", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_used_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("user_agent", sa.String(length=255), nullable=True),
        sa.Column("ip_address", sa.String(length=45), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_user_sessions_user_id", "user_sessions", ["user_id"])
    op.create_index("uq_user_sessions_refresh_hash", "user_sessions", ["refresh_token_hash"], unique=True)
    op.create_index("ix_user_sessions_expires_at", "user_sessions", ["expires_at"])


def downgrade() -> None:
    op.drop_table("user_sessions")
    op.drop_table("gym_brandings")
