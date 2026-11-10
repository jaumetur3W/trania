"""workout tracking and progression

Revision ID: 0007
Revises: 0006
Create Date: 2026-11-09 17:25:09.684559
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = '0007'
down_revision = '0006'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('workout_logs',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('member_id', sa.Uuid(), nullable=False),
    sa.Column('plan_id', sa.Uuid(), nullable=True),
    sa.Column('session_id', sa.Uuid(), nullable=True),
    sa.Column('session_name', sa.String(length=80), nullable=False),
    sa.Column('status', sa.String(length=12), server_default='in_progress', nullable=False),
    sa.Column('started_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('finished_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('feeling', sa.SmallInteger(), nullable=True),
    sa.Column('notes', sa.String(length=1000), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.CheckConstraint("status IN ('in_progress','completed','abandoned')", name=op.f('ck_workout_logs_status_valid')),
    sa.CheckConstraint('feeling IS NULL OR feeling BETWEEN 1 AND 5', name=op.f('ck_workout_logs_feeling_valid')),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_workout_logs_gym_id_gyms'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['member_id'], ['members.id'], name=op.f('fk_workout_logs_member_id_members'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['plan_id'], ['workout_plans.id'], name=op.f('fk_workout_logs_plan_id_workout_plans'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['session_id'], ['workout_sessions.id'], name=op.f('fk_workout_logs_session_id_workout_sessions'), ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_workout_logs'))
    )
    op.create_index(op.f('ix_workout_logs_gym_id'), 'workout_logs', ['gym_id'], unique=False)
    op.create_index('ix_workout_logs_member_finished', 'workout_logs', ['member_id', 'finished_at'], unique=False)
    op.create_index('uq_workout_logs_one_open', 'workout_logs', ['member_id'], unique=True, postgresql_where=sa.text("status = 'in_progress'"))
    op.create_table('exercise_logs',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('workout_log_id', sa.Uuid(), nullable=False),
    sa.Column('workout_exercise_id', sa.Uuid(), nullable=True),
    sa.Column('exercise_id', sa.Uuid(), nullable=False),
    sa.Column('substituted_for_exercise_id', sa.Uuid(), nullable=True),
    sa.Column('position', sa.SmallInteger(), nullable=False),
    sa.Column('target_sets', sa.SmallInteger(), nullable=False),
    sa.Column('reps_min', sa.SmallInteger(), nullable=False),
    sa.Column('reps_max', sa.SmallInteger(), nullable=False),
    sa.Column('rest_seconds', sa.Integer(), nullable=False),
    sa.Column('rir_target', sa.SmallInteger(), nullable=False),
    sa.Column('notes', sa.String(length=500), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.ForeignKeyConstraint(['exercise_id'], ['exercises.id'], name=op.f('fk_exercise_logs_exercise_id_exercises'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_exercise_logs_gym_id_gyms'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['substituted_for_exercise_id'], ['exercises.id'], name=op.f('fk_exercise_logs_substituted_for_exercise_id_exercises'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['workout_exercise_id'], ['workout_exercises.id'], name=op.f('fk_exercise_logs_workout_exercise_id_workout_exercises'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['workout_log_id'], ['workout_logs.id'], name=op.f('fk_exercise_logs_workout_log_id_workout_logs'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_exercise_logs'))
    )
    op.create_index(op.f('ix_exercise_logs_exercise_id'), 'exercise_logs', ['exercise_id'], unique=False)
    op.create_index(op.f('ix_exercise_logs_gym_id'), 'exercise_logs', ['gym_id'], unique=False)
    op.create_index(op.f('ix_exercise_logs_workout_log_id'), 'exercise_logs', ['workout_log_id'], unique=False)
    op.create_table('recommendations',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('member_id', sa.Uuid(), nullable=False),
    sa.Column('exercise_id', sa.Uuid(), nullable=True),
    sa.Column('workout_log_id', sa.Uuid(), nullable=True),
    sa.Column('kind', sa.String(length=20), nullable=False),
    sa.Column('message', sa.Text(), nullable=False),
    sa.Column('reasons', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('confidence', sa.String(length=8), nullable=False),
    sa.Column('details', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('status', sa.String(length=12), server_default='pending', nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('resolved_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('resolved_by', sa.Uuid(), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.CheckConstraint("confidence IN ('low','medium','high')", name=op.f('ck_recommendations_confidence_valid')),
    sa.CheckConstraint("status IN ('pending','applied','dismissed','superseded')", name=op.f('ck_recommendations_status_valid')),
    sa.ForeignKeyConstraint(['exercise_id'], ['exercises.id'], name=op.f('fk_recommendations_exercise_id_exercises'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_recommendations_gym_id_gyms'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['member_id'], ['members.id'], name=op.f('fk_recommendations_member_id_members'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['resolved_by'], ['users.id'], name=op.f('fk_recommendations_resolved_by_users'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['workout_log_id'], ['workout_logs.id'], name=op.f('fk_recommendations_workout_log_id_workout_logs'), ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_recommendations'))
    )
    op.create_index(op.f('ix_recommendations_gym_id'), 'recommendations', ['gym_id'], unique=False)
    op.create_index('ix_recommendations_member_status', 'recommendations', ['member_id', 'status', 'created_at'], unique=False)
    op.create_table('sets',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('exercise_log_id', sa.Uuid(), nullable=False),
    sa.Column('set_number', sa.SmallInteger(), nullable=False),
    sa.Column('reps', sa.SmallInteger(), nullable=False),
    sa.Column('weight_kg', sa.Numeric(precision=6, scale=2), nullable=False),
    sa.Column('rir', sa.SmallInteger(), nullable=True),
    sa.Column('rpe', sa.Numeric(precision=3, scale=1), nullable=True),
    sa.Column('is_warmup', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('completed_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.CheckConstraint('reps BETWEEN 1 AND 100', name=op.f('ck_sets_reps_valid')),
    sa.CheckConstraint('rir IS NULL OR rir BETWEEN 0 AND 10', name=op.f('ck_sets_rir_valid')),
    sa.CheckConstraint('rpe IS NULL OR (rpe >= 1 AND rpe <= 10)', name=op.f('ck_sets_rpe_valid')),
    sa.CheckConstraint('weight_kg >= 0 AND weight_kg <= 1000', name=op.f('ck_sets_weight_valid')),
    sa.ForeignKeyConstraint(['exercise_log_id'], ['exercise_logs.id'], name=op.f('fk_sets_exercise_log_id_exercise_logs'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_sets_gym_id_gyms'), ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_sets'))
    )
    op.create_index(op.f('ix_sets_exercise_log_id'), 'sets', ['exercise_log_id'], unique=False)
    op.create_index(op.f('ix_sets_gym_id'), 'sets', ['gym_id'], unique=False)
    op.create_table('personal_records',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('member_id', sa.Uuid(), nullable=False),
    sa.Column('exercise_id', sa.Uuid(), nullable=False),
    sa.Column('kind', sa.String(length=12), nullable=False),
    sa.Column('value', sa.Numeric(precision=8, scale=2), nullable=False),
    sa.Column('reps', sa.SmallInteger(), nullable=False),
    sa.Column('weight_kg', sa.Numeric(precision=6, scale=2), nullable=False),
    sa.Column('set_id', sa.Uuid(), nullable=True),
    sa.Column('achieved_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.CheckConstraint("kind IN ('max_weight','est_1rm','max_reps')", name=op.f('ck_personal_records_kind_valid')),
    sa.ForeignKeyConstraint(['exercise_id'], ['exercises.id'], name=op.f('fk_personal_records_exercise_id_exercises'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_personal_records_gym_id_gyms'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['member_id'], ['members.id'], name=op.f('fk_personal_records_member_id_members'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['set_id'], ['sets.id'], name=op.f('fk_personal_records_set_id_sets'), ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_personal_records'))
    )
    op.create_index(op.f('ix_personal_records_gym_id'), 'personal_records', ['gym_id'], unique=False)
    op.create_index('ix_personal_records_lookup', 'personal_records', ['member_id', 'exercise_id', 'kind', 'value'], unique=False)


def downgrade() -> None:
    op.drop_index('ix_personal_records_lookup', table_name='personal_records')
    op.drop_index(op.f('ix_personal_records_gym_id'), table_name='personal_records')
    op.drop_table('personal_records')
    op.drop_index(op.f('ix_sets_gym_id'), table_name='sets')
    op.drop_index(op.f('ix_sets_exercise_log_id'), table_name='sets')
    op.drop_table('sets')
    op.drop_index('ix_recommendations_member_status', table_name='recommendations')
    op.drop_index(op.f('ix_recommendations_gym_id'), table_name='recommendations')
    op.drop_table('recommendations')
    op.drop_index(op.f('ix_exercise_logs_workout_log_id'), table_name='exercise_logs')
    op.drop_index(op.f('ix_exercise_logs_gym_id'), table_name='exercise_logs')
    op.drop_index(op.f('ix_exercise_logs_exercise_id'), table_name='exercise_logs')
    op.drop_table('exercise_logs')
    op.drop_index('uq_workout_logs_one_open', table_name='workout_logs', postgresql_where=sa.text("status = 'in_progress'"))
    op.drop_index('ix_workout_logs_member_finished', table_name='workout_logs')
    op.drop_index(op.f('ix_workout_logs_gym_id'), table_name='workout_logs')
    op.drop_table('workout_logs')
