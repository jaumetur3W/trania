"""profile photos

Revision ID: 0005
Revises: 0004
Create Date: 2026-11-09 17:12:39.647224
"""
from alembic import op
import sqlalchemy as sa


revision = '0005'
down_revision = '0004'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('members', sa.Column('photo_path', sa.String(length=80), nullable=True))
    op.drop_column('members', 'photo_url')
    op.add_column('users', sa.Column('avatar_path', sa.String(length=80), nullable=True))


def downgrade() -> None:
    op.drop_column('users', 'avatar_path')
    op.add_column('members', sa.Column('photo_url', sa.VARCHAR(length=500), autoincrement=False, nullable=True))
    op.drop_column('members', 'photo_path')
