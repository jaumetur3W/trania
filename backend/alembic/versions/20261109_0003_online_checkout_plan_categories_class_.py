"""online checkout, plan categories, class teachers

Revision ID: 0003
Revises: 0002
Create Date: 2026-11-09 16:52:34.334566
"""
from alembic import op
import sqlalchemy as sa


revision = '0003'
down_revision = '0002'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('checkout_sessions',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('member_id', sa.Uuid(), nullable=False),
    sa.Column('plan_id', sa.Uuid(), nullable=False),
    sa.Column('payment_id', sa.Uuid(), nullable=False),
    sa.Column('provider', sa.String(length=20), nullable=False),
    sa.Column('provider_session_id', sa.String(length=255), nullable=False),
    sa.Column('checkout_url', sa.String(length=2000), nullable=True),
    sa.Column('status', sa.String(length=10), server_default='open', nullable=False),
    sa.Column('membership_id', sa.Uuid(), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("status IN ('open','completed','expired','failed')", name=op.f('ck_checkout_sessions_status_valid')),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_checkout_sessions_gym_id_gyms'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['member_id'], ['members.id'], name=op.f('fk_checkout_sessions_member_id_members'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['membership_id'], ['memberships.id'], name=op.f('fk_checkout_sessions_membership_id_memberships'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['payment_id'], ['payments.id'], name=op.f('fk_checkout_sessions_payment_id_payments'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['plan_id'], ['membership_plans.id'], name=op.f('fk_checkout_sessions_plan_id_membership_plans'), ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_checkout_sessions')),
    sa.UniqueConstraint('payment_id', name=op.f('uq_checkout_sessions_payment_id')),
    sa.UniqueConstraint('provider', 'provider_session_id', name='uq_checkout_provider_session')
    )
    op.create_index(op.f('ix_checkout_sessions_gym_id'), 'checkout_sessions', ['gym_id'], unique=False)
    op.create_index(op.f('ix_checkout_sessions_member_id'), 'checkout_sessions', ['member_id'], unique=False)
    op.add_column('classes', sa.Column('default_trainer_id', sa.Uuid(), nullable=True))
    op.create_foreign_key(op.f('fk_classes_default_trainer_id_employees'), 'classes', 'employees', ['default_trainer_id'], ['id'], ondelete='SET NULL')
    op.add_column('membership_plans', sa.Column('category', sa.String(length=10), server_default='access', nullable=False))
    op.add_column('memberships', sa.Column('category', sa.String(length=10), server_default='access', nullable=False))
    op.add_column('schedules', sa.Column('series_id', sa.Uuid(), nullable=True))
    op.create_check_constraint(op.f('ck_membership_plans_category_valid'), 'membership_plans',
                               "category IN ('access','classes','addon')")
    bind = op.get_bind()
    bind.execute(sa.text("INSERT INTO permissions (code) VALUES ('checkout:self')"))
    for role in ('SUPERADMIN', 'MEMBER'):
        bind.execute(sa.text("INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p "
                             "WHERE r.name = :r AND p.code = 'checkout:self'"), {"r": role})
    op.create_index(op.f('ix_schedules_series_id'), 'schedules', ['series_id'], unique=False)


def downgrade() -> None:
    op.get_bind().execute(sa.text("DELETE FROM permissions WHERE code = 'checkout:self'"))
    op.drop_constraint(op.f('ck_membership_plans_category_valid'), 'membership_plans', type_='check')
    op.drop_index(op.f('ix_schedules_series_id'), table_name='schedules')
    op.drop_column('schedules', 'series_id')
    op.drop_column('memberships', 'category')
    op.drop_column('membership_plans', 'category')
    op.drop_constraint(op.f('fk_classes_default_trainer_id_employees'), 'classes', type_='foreignkey')
    op.drop_column('classes', 'default_trainer_id')
    op.drop_index(op.f('ix_checkout_sessions_member_id'), table_name='checkout_sessions')
    op.drop_index(op.f('ix_checkout_sessions_gym_id'), table_name='checkout_sessions')
    op.drop_table('checkout_sessions')
