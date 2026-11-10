"""unified users and invitations

Revision ID: 0016
Revises: 0015
Create Date: 2026-11-10 23:55:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0016'
down_revision: Union[str, None] = '0015'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Campos de invitación en users
    op.add_column('users', sa.Column('invitation_token', sa.String(length=100), nullable=True))
    op.add_column('users', sa.Column('invitation_sent_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('users', sa.Column('invitation_accepted_at', sa.DateTime(timezone=True), nullable=True))
    op.create_index(
        'ix_users_invitation_token',
        'users',
        ['invitation_token'],
        unique=True,
        postgresql_where=sa.text('deleted_at IS NULL AND invitation_token IS NOT NULL')
    )

    # 2. Relajar uq_members_user_id global -> uq_members_gym_user compuesto
    op.drop_constraint('uq_members_user_id', 'members', type_='unique')
    op.create_index(
        'uq_members_gym_user',
        'members',
        ['gym_id', 'user_id'],
        unique=True,
        postgresql_where=sa.text('deleted_at IS NULL AND user_id IS NOT NULL')
    )

    # 3. Relajar uq_employees_user_id global -> uq_employees_gym_user compuesto
    op.drop_constraint('uq_employees_user_id', 'employees', type_='unique')
    op.create_index(
        'uq_employees_gym_user',
        'employees',
        ['gym_id', 'user_id'],
        unique=True,
        postgresql_where=sa.text('deleted_at IS NULL AND user_id IS NOT NULL')
    )


def downgrade() -> None:
    # 1. Restaurar uq_employees_user_id
    op.drop_index('uq_employees_gym_user', table_name='employees')
    op.create_unique_constraint('uq_employees_user_id', 'employees', ['user_id'])

    # 2. Restaurar uq_members_user_id
    op.drop_index('uq_members_gym_user', table_name='members')
    op.create_unique_constraint('uq_members_user_id', 'members', ['user_id'])

    # 3. Eliminar campos de invitación de users
    op.drop_index('ix_users_invitation_token', table_name='users')
    op.drop_column('users', 'invitation_accepted_at')
    op.drop_column('users', 'invitation_sent_at')
    op.drop_column('users', 'invitation_token')
