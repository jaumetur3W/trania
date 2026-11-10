"""sports intelligence schema

Revision ID: 0004
Revises: 0003
Create Date: 2026-11-09 17:02:06.900627
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = '0004'
down_revision = '0003'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('muscle_groups',
    sa.Column('code', sa.String(length=30), nullable=False),
    sa.Column('name', sa.String(length=60), nullable=False),
    sa.PrimaryKeyConstraint('code', name=op.f('pk_muscle_groups'))
    )
    op.create_table('exercises',
    sa.Column('gym_id', sa.Uuid(), nullable=True),
    sa.Column('slug', sa.String(length=80), nullable=False),
    sa.Column('name', sa.String(length=150), nullable=False),
    sa.Column('description', sa.Text(), nullable=True),
    sa.Column('primary_muscle', sa.String(length=30), nullable=False),
    sa.Column('secondary_muscles', sa.ARRAY(sa.String(length=30)), server_default=sa.text("'{}'"), nullable=False),
    sa.Column('movement_pattern', sa.String(length=50), nullable=False),
    sa.Column('exercise_type', sa.String(length=10), nullable=False),
    sa.Column('equipment', sa.ARRAY(sa.String(length=20)), nullable=False),
    sa.Column('difficulty', sa.SmallInteger(), nullable=False),
    sa.Column('joint_stress', sa.ARRAY(sa.String(length=20)), server_default=sa.text("'{}'"), nullable=False),
    sa.Column('technique', sa.Text(), nullable=True),
    sa.Column('common_mistakes', sa.ARRAY(sa.Text()), server_default=sa.text("'{}'"), nullable=False),
    sa.Column('sets_min', sa.SmallInteger(), server_default='2', nullable=False),
    sa.Column('sets_max', sa.SmallInteger(), server_default='4', nullable=False),
    sa.Column('reps_min', sa.SmallInteger(), nullable=False),
    sa.Column('reps_max', sa.SmallInteger(), nullable=False),
    sa.Column('rest_seconds', sa.Integer(), nullable=False),
    sa.Column('rir_recommended', sa.SmallInteger(), nullable=False),
    sa.Column('is_active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("exercise_type IN ('compound','isolation')", name=op.f('ck_exercises_type_valid')),
    sa.CheckConstraint('difficulty BETWEEN 1 AND 3', name=op.f('ck_exercises_difficulty_valid')),
    sa.CheckConstraint('reps_min > 0 AND reps_max >= reps_min', name=op.f('ck_exercises_reps_valid')),
    sa.CheckConstraint('sets_min > 0 AND sets_max >= sets_min', name=op.f('ck_exercises_sets_valid')),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_exercises_gym_id_gyms'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['primary_muscle'], ['muscle_groups.code'], name=op.f('fk_exercises_primary_muscle_muscle_groups')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_exercises'))
    )
    op.create_index(op.f('ix_exercises_gym_id'), 'exercises', ['gym_id'], unique=False)
    op.create_index('ix_exercises_primary', 'exercises', ['primary_muscle'], unique=False)
    op.create_index('uq_exercises_global_slug', 'exercises', ['slug'], unique=True, postgresql_where=sa.text('gym_id IS NULL'))
    op.create_index('uq_exercises_gym_slug', 'exercises', ['gym_id', 'slug'], unique=True, postgresql_where=sa.text('gym_id IS NOT NULL'))
    op.create_table('sport_profiles',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('member_id', sa.Uuid(), nullable=False),
    sa.Column('goal', sa.String(length=20), nullable=False),
    sa.Column('experience_level', sa.String(length=15), nullable=False),
    sa.Column('days_per_week', sa.SmallInteger(), nullable=False),
    sa.Column('session_minutes', sa.SmallInteger(), nullable=False),
    sa.Column('equipment', sa.ARRAY(sa.String(length=20)), nullable=False),
    sa.Column('limitations', sa.ARRAY(sa.String(length=20)), server_default=sa.text("'{}'"), nullable=False),
    sa.Column('limitations_note', sa.String(length=500), nullable=True),
    sa.Column('disliked_exercise_ids', sa.ARRAY(sa.UUID()), server_default=sa.text("'{}'"), nullable=False),
    sa.Column('preferred_exercise_ids', sa.ARRAY(sa.UUID()), server_default=sa.text("'{}'"), nullable=False),
    sa.Column('height_cm', sa.Numeric(precision=5, scale=1), nullable=True),
    sa.Column('weight_kg', sa.Numeric(precision=5, scale=1), nullable=True),
    sa.Column('sports_history', sa.String(length=1000), nullable=True),
    sa.Column('health_data_consent_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("experience_level IN ('beginner','intermediate','advanced')", name=op.f('ck_sport_profiles_level_valid')),
    sa.CheckConstraint("goal IN ('hypertrophy','strength','fat_loss','reconditioning','maintenance')", name=op.f('ck_sport_profiles_goal_valid')),
    sa.CheckConstraint('days_per_week BETWEEN 1 AND 7', name=op.f('ck_sport_profiles_days_valid')),
    sa.CheckConstraint('session_minutes BETWEEN 15 AND 240', name=op.f('ck_sport_profiles_minutes_valid')),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_sport_profiles_gym_id_gyms'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['member_id'], ['members.id'], name=op.f('fk_sport_profiles_member_id_members'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_sport_profiles')),
    sa.UniqueConstraint('member_id', name=op.f('uq_sport_profiles_member_id'))
    )
    op.create_index(op.f('ix_sport_profiles_gym_id'), 'sport_profiles', ['gym_id'], unique=False)
    op.create_table('workout_plans',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('member_id', sa.Uuid(), nullable=False),
    sa.Column('name', sa.String(length=150), nullable=False),
    sa.Column('goal', sa.String(length=20), nullable=False),
    sa.Column('status', sa.String(length=10), server_default='active', nullable=False),
    sa.Column('generator_version', sa.String(length=30), nullable=False),
    sa.Column('params', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('rationale', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('warnings', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('weekly_sets', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('created_by', sa.Uuid(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.CheckConstraint("status IN ('active','archived')", name=op.f('ck_workout_plans_status_valid')),
    sa.ForeignKeyConstraint(['created_by'], ['users.id'], name=op.f('fk_workout_plans_created_by_users'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_workout_plans_gym_id_gyms'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['member_id'], ['members.id'], name=op.f('fk_workout_plans_member_id_members'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_workout_plans'))
    )
    op.create_index(op.f('ix_workout_plans_gym_id'), 'workout_plans', ['gym_id'], unique=False)
    op.create_index(op.f('ix_workout_plans_member_id'), 'workout_plans', ['member_id'], unique=False)
    op.create_index('uq_workout_plans_one_active', 'workout_plans', ['member_id'], unique=True, postgresql_where=sa.text("status = 'active'"))
    op.create_table('workout_sessions',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('plan_id', sa.Uuid(), nullable=False),
    sa.Column('day_index', sa.SmallInteger(), nullable=False),
    sa.Column('name', sa.String(length=80), nullable=False),
    sa.Column('focus', sa.ARRAY(sa.String(length=30)), nullable=False),
    sa.Column('est_minutes', sa.SmallInteger(), nullable=False),
    sa.Column('status', sa.String(length=10), server_default='planned', nullable=False),
    sa.Column('performed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.CheckConstraint("status IN ('planned','completed','skipped')", name=op.f('ck_workout_sessions_status_valid')),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_workout_sessions_gym_id_gyms'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['plan_id'], ['workout_plans.id'], name=op.f('fk_workout_sessions_plan_id_workout_plans'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_workout_sessions'))
    )
    op.create_index(op.f('ix_workout_sessions_gym_id'), 'workout_sessions', ['gym_id'], unique=False)
    op.create_index(op.f('ix_workout_sessions_plan_id'), 'workout_sessions', ['plan_id'], unique=False)
    op.create_table('workout_exercises',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('session_id', sa.Uuid(), nullable=False),
    sa.Column('exercise_id', sa.Uuid(), nullable=False),
    sa.Column('position', sa.SmallInteger(), nullable=False),
    sa.Column('role', sa.String(length=10), nullable=False),
    sa.Column('sets', sa.SmallInteger(), nullable=False),
    sa.Column('reps_min', sa.SmallInteger(), nullable=False),
    sa.Column('reps_max', sa.SmallInteger(), nullable=False),
    sa.Column('rest_seconds', sa.Integer(), nullable=False),
    sa.Column('rir_target', sa.SmallInteger(), nullable=False),
    sa.Column('justification', sa.Text(), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.ForeignKeyConstraint(['exercise_id'], ['exercises.id'], name=op.f('fk_workout_exercises_exercise_id_exercises'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_workout_exercises_gym_id_gyms'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['session_id'], ['workout_sessions.id'], name=op.f('fk_workout_exercises_session_id_workout_sessions'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_workout_exercises'))
    )
    op.create_index(op.f('ix_workout_exercises_gym_id'), 'workout_exercises', ['gym_id'], unique=False)
    op.create_index(op.f('ix_workout_exercises_session_id'), 'workout_exercises', ['session_id'], unique=False)

    _seed()


_MUSCLES = {"chest": "Pecho", "lats": "Dorsales", "upper_back": "Espalda alta", "shoulders": "Hombros",
            "rear_delts": "Deltoides posterior", "biceps": "Bíceps", "triceps": "Tríceps", "quads": "Cuádriceps",
            "hamstrings": "Isquiotibiales", "glutes": "Glúteos", "calves": "Gemelos", "abs": "Abdominales"}
_PERMS = ["exercises:read", "exercises:manage", "sport:read", "sport:write", "workouts:read", "workouts:generate", "workouts:self"]
_ROLE_PERMS = {
    "SUPERADMIN": _PERMS,
    "ADMIN": ["exercises:manage", "exercises:read", "sport:read", "sport:write", "workouts:generate", "workouts:read"],
    "TRAINER": ["exercises:read", "sport:read", "sport:write", "workouts:generate", "workouts:read"],
    "MEMBER": ["exercises:read", "workouts:self"],
}


def _seed() -> None:
    bind = op.get_bind()
    for code, name in _MUSCLES.items():
        bind.execute(sa.text("INSERT INTO muscle_groups (code, name) VALUES (:c, :n)"), {"c": code, "n": name})
    for code in _PERMS:
        bind.execute(sa.text("INSERT INTO permissions (code) VALUES (:c)"), {"c": code})
    for role, codes in _ROLE_PERMS.items():
        for code in codes:
            bind.execute(sa.text("INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p "
                                 "WHERE r.name = :r AND p.code = :c"), {"r": role, "c": code})


def downgrade() -> None:
    op.get_bind().execute(sa.text("DELETE FROM permissions WHERE code = ANY(:c)"), {"c": _PERMS})
    op.drop_index(op.f('ix_workout_exercises_session_id'), table_name='workout_exercises')
    op.drop_index(op.f('ix_workout_exercises_gym_id'), table_name='workout_exercises')
    op.drop_table('workout_exercises')
    op.drop_index(op.f('ix_workout_sessions_plan_id'), table_name='workout_sessions')
    op.drop_index(op.f('ix_workout_sessions_gym_id'), table_name='workout_sessions')
    op.drop_table('workout_sessions')
    op.drop_index('uq_workout_plans_one_active', table_name='workout_plans', postgresql_where=sa.text("status = 'active'"))
    op.drop_index(op.f('ix_workout_plans_member_id'), table_name='workout_plans')
    op.drop_index(op.f('ix_workout_plans_gym_id'), table_name='workout_plans')
    op.drop_table('workout_plans')
    op.drop_index(op.f('ix_sport_profiles_gym_id'), table_name='sport_profiles')
    op.drop_table('sport_profiles')
    op.drop_index('uq_exercises_gym_slug', table_name='exercises', postgresql_where=sa.text('gym_id IS NOT NULL'))
    op.drop_index('uq_exercises_global_slug', table_name='exercises', postgresql_where=sa.text('gym_id IS NULL'))
    op.drop_index('ix_exercises_primary', table_name='exercises')
    op.drop_index(op.f('ix_exercises_gym_id'), table_name='exercises')
    op.drop_table('exercises')
    op.drop_table('muscle_groups')
