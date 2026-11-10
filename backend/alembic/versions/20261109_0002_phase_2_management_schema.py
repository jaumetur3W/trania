"""phase 2 management schema

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-09 16:30:23.833280
"""
from alembic import op
import sqlalchemy as sa


revision = '0002'
down_revision = '0001'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('classes',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('name', sa.String(length=100), nullable=False),
    sa.Column('description', sa.String(length=500), nullable=True),
    sa.Column('default_capacity', sa.Integer(), nullable=True),
    sa.Column('duration_minutes', sa.Integer(), server_default='60', nullable=False),
    sa.Column('is_active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_classes_gym_id_gyms'), ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_classes')),
    sa.UniqueConstraint('gym_id', 'name', name='uq_classes_gym_name')
    )
    op.create_index(op.f('ix_classes_gym_id'), 'classes', ['gym_id'], unique=False)
    op.create_table('membership_plans',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('name', sa.String(length=100), nullable=False),
    sa.Column('description', sa.String(length=500), nullable=True),
    sa.Column('price_cents', sa.BigInteger(), nullable=False),
    sa.Column('currency', sa.String(length=3), server_default='EUR', nullable=False),
    sa.Column('duration_days', sa.Integer(), nullable=False),
    sa.Column('is_active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('duration_days > 0', name=op.f('ck_membership_plans_duration_pos')),
    sa.CheckConstraint('price_cents >= 0', name=op.f('ck_membership_plans_price_nonneg')),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_membership_plans_gym_id_gyms'), ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_membership_plans'))
    )
    op.create_index(op.f('ix_membership_plans_gym_id'), 'membership_plans', ['gym_id'], unique=False)
    op.create_table('rooms',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('name', sa.String(length=100), nullable=False),
    sa.Column('capacity', sa.Integer(), nullable=False),
    sa.Column('is_active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('capacity > 0', name=op.f('ck_rooms_capacity_pos')),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_rooms_gym_id_gyms'), ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_rooms')),
    sa.UniqueConstraint('gym_id', 'name', name='uq_rooms_gym_name')
    )
    op.create_index(op.f('ix_rooms_gym_id'), 'rooms', ['gym_id'], unique=False)
    op.create_table('employees',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('user_id', sa.Uuid(), nullable=True),
    sa.Column('first_name', sa.String(length=100), nullable=False),
    sa.Column('last_name', sa.String(length=150), nullable=False),
    sa.Column('email', sa.String(length=254), nullable=True),
    sa.Column('phone', sa.String(length=40), nullable=True),
    sa.Column('job_title', sa.String(length=100), nullable=True),
    sa.Column('is_trainer', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('specialties', sa.ARRAY(sa.String(length=60)), server_default=sa.text("'{}'"), nullable=False),
    sa.Column('hired_at', sa.Date(), nullable=True),
    sa.Column('is_active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('deleted_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_employees_gym_id_gyms'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_employees_user_id_users'), ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_employees')),
    sa.UniqueConstraint('user_id', name=op.f('uq_employees_user_id'))
    )
    op.create_index(op.f('ix_employees_gym_id'), 'employees', ['gym_id'], unique=False)
    op.create_table('equipment',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('room_id', sa.Uuid(), nullable=True),
    sa.Column('name', sa.String(length=150), nullable=False),
    sa.Column('category', sa.String(length=20), nullable=False),
    sa.Column('status', sa.String(length=20), server_default='available', nullable=False),
    sa.Column('serial_number', sa.String(length=80), nullable=True),
    sa.Column('notes', sa.Text(), nullable=True),
    sa.Column('is_active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("category IN ('machine','bench','barbell','dumbbell','pulley','accessory','other')", name=op.f('ck_equipment_category_valid')),
    sa.CheckConstraint("status IN ('available','out_of_order','maintenance')", name=op.f('ck_equipment_status_valid')),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_equipment_gym_id_gyms'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['room_id'], ['rooms.id'], name=op.f('fk_equipment_room_id_rooms'), ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_equipment'))
    )
    op.create_index(op.f('ix_equipment_gym_id'), 'equipment', ['gym_id'], unique=False)
    op.create_table('equipment_events',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('equipment_id', sa.Uuid(), nullable=False),
    sa.Column('kind', sa.String(length=15), nullable=False),
    sa.Column('description', sa.String(length=500), nullable=True),
    sa.Column('created_by', sa.Uuid(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.CheckConstraint("kind IN ('breakdown','maintenance','repaired')", name=op.f('ck_equipment_events_kind_valid')),
    sa.ForeignKeyConstraint(['created_by'], ['users.id'], name=op.f('fk_equipment_events_created_by_users'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['equipment_id'], ['equipment.id'], name=op.f('fk_equipment_events_equipment_id_equipment'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_equipment_events_gym_id_gyms'), ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_equipment_events'))
    )
    op.create_index(op.f('ix_equipment_events_equipment_id'), 'equipment_events', ['equipment_id'], unique=False)
    op.create_index(op.f('ix_equipment_events_gym_id'), 'equipment_events', ['gym_id'], unique=False)
    op.create_table('members',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('user_id', sa.Uuid(), nullable=True),
    sa.Column('trainer_id', sa.Uuid(), nullable=True),
    sa.Column('first_name', sa.String(length=100), nullable=False),
    sa.Column('last_name', sa.String(length=150), nullable=False),
    sa.Column('email', sa.String(length=254), nullable=True),
    sa.Column('phone', sa.String(length=40), nullable=True),
    sa.Column('birth_date', sa.Date(), nullable=True),
    sa.Column('sex', sa.String(length=10), nullable=True),
    sa.Column('photo_url', sa.String(length=500), nullable=True),
    sa.Column('emergency_contact', sa.String(length=300), nullable=True),
    sa.Column('notes', sa.Text(), nullable=True),
    sa.Column('status', sa.String(length=10), server_default='active', nullable=False),
    sa.Column('joined_at', sa.Date(), server_default=sa.text('CURRENT_DATE'), nullable=False),
    sa.Column('left_at', sa.Date(), nullable=True),
    sa.Column('access_code', sa.String(length=64), nullable=False),
    sa.Column('deleted_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("sex IS NULL OR sex IN ('male','female')", name=op.f('ck_members_sex_valid')),
    sa.CheckConstraint("status IN ('active','inactive')", name=op.f('ck_members_status_valid')),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_members_gym_id_gyms'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['trainer_id'], ['employees.id'], name=op.f('fk_members_trainer_id_employees'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_members_user_id_users'), ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_members')),
    sa.UniqueConstraint('access_code', name=op.f('uq_members_access_code')),
    sa.UniqueConstraint('user_id', name=op.f('uq_members_user_id'))
    )
    op.create_index(op.f('ix_members_gym_id'), 'members', ['gym_id'], unique=False)
    op.create_index('ix_members_gym_status', 'members', ['gym_id', 'status'], unique=False)
    op.create_index(op.f('ix_members_trainer_id'), 'members', ['trainer_id'], unique=False)
    op.create_table('schedules',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('class_id', sa.Uuid(), nullable=False),
    sa.Column('room_id', sa.Uuid(), nullable=True),
    sa.Column('trainer_id', sa.Uuid(), nullable=True),
    sa.Column('starts_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('ends_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('capacity', sa.Integer(), nullable=False),
    sa.Column('status', sa.String(length=10), server_default='scheduled', nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("status IN ('scheduled','cancelled')", name=op.f('ck_schedules_status_valid')),
    sa.CheckConstraint('capacity > 0', name=op.f('ck_schedules_capacity_pos')),
    sa.CheckConstraint('ends_at > starts_at', name=op.f('ck_schedules_times_valid')),
    sa.ForeignKeyConstraint(['class_id'], ['classes.id'], name=op.f('fk_schedules_class_id_classes'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_schedules_gym_id_gyms'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['room_id'], ['rooms.id'], name=op.f('fk_schedules_room_id_rooms'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['trainer_id'], ['employees.id'], name=op.f('fk_schedules_trainer_id_employees'), ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_schedules'))
    )
    op.create_index(op.f('ix_schedules_gym_id'), 'schedules', ['gym_id'], unique=False)
    op.create_index('ix_schedules_gym_start', 'schedules', ['gym_id', 'starts_at'], unique=False)
    op.create_table('access_logs',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('member_id', sa.Uuid(), nullable=True),
    sa.Column('direction', sa.String(length=3), nullable=False),
    sa.Column('result', sa.String(length=7), nullable=False),
    sa.Column('reason', sa.String(length=60), nullable=True),
    sa.Column('method', sa.String(length=10), server_default='qr', nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.CheckConstraint("direction IN ('in','out')", name=op.f('ck_access_logs_direction_valid')),
    sa.CheckConstraint("result IN ('granted','denied')", name=op.f('ck_access_logs_result_valid')),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_access_logs_gym_id_gyms'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['member_id'], ['members.id'], name=op.f('fk_access_logs_member_id_members'), ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_access_logs'))
    )
    op.create_index('ix_access_logs_gym_created', 'access_logs', ['gym_id', 'created_at'], unique=False)
    op.create_index(op.f('ix_access_logs_gym_id'), 'access_logs', ['gym_id'], unique=False)
    op.create_index(op.f('ix_access_logs_member_id'), 'access_logs', ['member_id'], unique=False)
    op.create_table('attendance',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('schedule_id', sa.Uuid(), nullable=False),
    sa.Column('member_id', sa.Uuid(), nullable=False),
    sa.Column('checked_in_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('recorded_by', sa.Uuid(), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_attendance_gym_id_gyms'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['member_id'], ['members.id'], name=op.f('fk_attendance_member_id_members'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['recorded_by'], ['users.id'], name=op.f('fk_attendance_recorded_by_users'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['schedule_id'], ['schedules.id'], name=op.f('fk_attendance_schedule_id_schedules'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_attendance')),
    sa.UniqueConstraint('schedule_id', 'member_id', name='uq_attendance_session_member')
    )
    op.create_index(op.f('ix_attendance_gym_id'), 'attendance', ['gym_id'], unique=False)
    op.create_table('bookings',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('schedule_id', sa.Uuid(), nullable=False),
    sa.Column('member_id', sa.Uuid(), nullable=False),
    sa.Column('status', sa.String(length=10), nullable=False),
    sa.Column('cancelled_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("status IN ('booked','waitlist','cancelled')", name=op.f('ck_bookings_status_valid')),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_bookings_gym_id_gyms'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['member_id'], ['members.id'], name=op.f('fk_bookings_member_id_members'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['schedule_id'], ['schedules.id'], name=op.f('fk_bookings_schedule_id_schedules'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_bookings'))
    )
    op.create_index(op.f('ix_bookings_gym_id'), 'bookings', ['gym_id'], unique=False)
    op.create_index(op.f('ix_bookings_member_id'), 'bookings', ['member_id'], unique=False)
    op.create_index('ix_bookings_schedule_status', 'bookings', ['schedule_id', 'status', 'created_at'], unique=False)
    op.create_index('uq_bookings_live', 'bookings', ['schedule_id', 'member_id'], unique=True, postgresql_where=sa.text("status IN ('booked','waitlist')"))
    op.create_table('memberships',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('member_id', sa.Uuid(), nullable=False),
    sa.Column('plan_id', sa.Uuid(), nullable=False),
    sa.Column('renewed_from_id', sa.Uuid(), nullable=True),
    sa.Column('start_date', sa.Date(), nullable=False),
    sa.Column('end_date', sa.Date(), nullable=False),
    sa.Column('price_cents', sa.BigInteger(), nullable=False),
    sa.Column('currency', sa.String(length=3), nullable=False),
    sa.Column('status', sa.String(length=10), server_default='active', nullable=False),
    sa.Column('cancelled_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("status IN ('active','cancelled')", name=op.f('ck_memberships_status_valid')),
    sa.CheckConstraint('end_date >= start_date', name=op.f('ck_memberships_dates_valid')),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_memberships_gym_id_gyms'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['member_id'], ['members.id'], name=op.f('fk_memberships_member_id_members'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['plan_id'], ['membership_plans.id'], name=op.f('fk_memberships_plan_id_membership_plans'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['renewed_from_id'], ['memberships.id'], name=op.f('fk_memberships_renewed_from_id_memberships'), ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_memberships'))
    )
    op.create_index(op.f('ix_memberships_gym_id'), 'memberships', ['gym_id'], unique=False)
    op.create_index('ix_memberships_member', 'memberships', ['member_id', 'end_date'], unique=False)
    op.create_table('payments',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('member_id', sa.Uuid(), nullable=False),
    sa.Column('membership_id', sa.Uuid(), nullable=True),
    sa.Column('amount_cents', sa.BigInteger(), nullable=False),
    sa.Column('refunded_cents', sa.BigInteger(), server_default='0', nullable=False),
    sa.Column('currency', sa.String(length=3), nullable=False),
    sa.Column('method', sa.String(length=10), nullable=False),
    sa.Column('status', sa.String(length=10), server_default='pending', nullable=False),
    sa.Column('reference', sa.String(length=100), nullable=True),
    sa.Column('concept', sa.String(length=200), nullable=True),
    sa.Column('paid_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("method IN ('cash','card','transfer','other')", name=op.f('ck_payments_method_valid')),
    sa.CheckConstraint("status IN ('pending','paid','failed')", name=op.f('ck_payments_status_valid')),
    sa.CheckConstraint('amount_cents > 0', name=op.f('ck_payments_amount_pos')),
    sa.CheckConstraint('refunded_cents >= 0 AND refunded_cents <= amount_cents', name=op.f('ck_payments_refund_valid')),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_payments_gym_id_gyms'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['member_id'], ['members.id'], name=op.f('fk_payments_member_id_members'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['membership_id'], ['memberships.id'], name=op.f('fk_payments_membership_id_memberships'), ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_payments'))
    )
    op.create_index('ix_payments_gym_created', 'payments', ['gym_id', 'created_at'], unique=False)
    op.create_index(op.f('ix_payments_gym_id'), 'payments', ['gym_id'], unique=False)
    op.create_index(op.f('ix_payments_member_id'), 'payments', ['member_id'], unique=False)
    op.create_table('invoices',
    sa.Column('gym_id', sa.Uuid(), nullable=False),
    sa.Column('payment_id', sa.Uuid(), nullable=False),
    sa.Column('number', sa.String(length=30), nullable=False),
    sa.Column('issued_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('total_cents', sa.BigInteger(), nullable=False),
    sa.Column('tax_rate_bp', sa.Integer(), server_default='0', nullable=False),
    sa.Column('customer_name', sa.String(length=260), nullable=False),
    sa.Column('customer_tax_id', sa.String(length=40), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('tax_rate_bp >= 0 AND tax_rate_bp <= 10000', name=op.f('ck_invoices_tax_valid')),
    sa.ForeignKeyConstraint(['gym_id'], ['gyms.id'], name=op.f('fk_invoices_gym_id_gyms'), ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['payment_id'], ['payments.id'], name=op.f('fk_invoices_payment_id_payments'), ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_invoices')),
    sa.UniqueConstraint('gym_id', 'number', name='uq_invoices_gym_number'),
    sa.UniqueConstraint('payment_id', name=op.f('uq_invoices_payment_id'))
    )
    op.create_index(op.f('ix_invoices_gym_id'), 'invoices', ['gym_id'], unique=False)

    _seed_rbac()


_PERMS = ["members:create", "members:read", "members:update", "members:delete", "employees:read",
          "employees:manage", "plans:read", "plans:manage", "memberships:read", "memberships:manage",
          "payments:read", "payments:manage", "reports:read", "facilities:read", "facilities:manage",
          "classes:read", "classes:manage", "bookings:manage", "bookings:self", "attendance:manage",
          "access:scan", "access:read", "dashboard:read"]
_ROLE_PERMS = {
    "SUPERADMIN": _PERMS,
    "ADMIN": ["access:read", "access:scan", "attendance:manage", "bookings:manage", "classes:manage",
              "classes:read", "dashboard:read", "employees:manage", "employees:read",
              "facilities:manage", "facilities:read", "members:create", "members:delete",
              "members:read", "members:update", "memberships:manage", "memberships:read",
              "payments:manage", "payments:read", "plans:manage", "plans:read", "reports:read"],
    "TRAINER": ["access:scan", "attendance:manage", "bookings:manage", "classes:read",
                "facilities:read", "members:read", "memberships:read", "plans:read"],
    "MEMBER": ["bookings:self", "classes:read", "plans:read"],
}


def _seed_rbac() -> None:
    bind = op.get_bind()
    for code in _PERMS:
        bind.execute(sa.text("INSERT INTO permissions (code) VALUES (:c)"), {"c": code})
    for role, codes in _ROLE_PERMS.items():
        for code in codes:
            bind.execute(
                sa.text("INSERT INTO role_permissions (role_id, permission_id) "
                        "SELECT r.id, p.id FROM roles r, permissions p WHERE r.name = :r AND p.code = :c"),
                {"r": role, "c": code},
            )


def _unseed_rbac() -> None:
    bind = op.get_bind()
    bind.execute(sa.text("DELETE FROM permissions WHERE code = ANY(:codes)"), {"codes": _PERMS})


def downgrade() -> None:
    _unseed_rbac()
    op.drop_index(op.f('ix_invoices_gym_id'), table_name='invoices')
    op.drop_table('invoices')
    op.drop_index(op.f('ix_payments_member_id'), table_name='payments')
    op.drop_index(op.f('ix_payments_gym_id'), table_name='payments')
    op.drop_index('ix_payments_gym_created', table_name='payments')
    op.drop_table('payments')
    op.drop_index('ix_memberships_member', table_name='memberships')
    op.drop_index(op.f('ix_memberships_gym_id'), table_name='memberships')
    op.drop_table('memberships')
    op.drop_index('uq_bookings_live', table_name='bookings', postgresql_where=sa.text("status IN ('booked','waitlist')"))
    op.drop_index('ix_bookings_schedule_status', table_name='bookings')
    op.drop_index(op.f('ix_bookings_member_id'), table_name='bookings')
    op.drop_index(op.f('ix_bookings_gym_id'), table_name='bookings')
    op.drop_table('bookings')
    op.drop_index(op.f('ix_attendance_gym_id'), table_name='attendance')
    op.drop_table('attendance')
    op.drop_index(op.f('ix_access_logs_member_id'), table_name='access_logs')
    op.drop_index(op.f('ix_access_logs_gym_id'), table_name='access_logs')
    op.drop_index('ix_access_logs_gym_created', table_name='access_logs')
    op.drop_table('access_logs')
    op.drop_index('ix_schedules_gym_start', table_name='schedules')
    op.drop_index(op.f('ix_schedules_gym_id'), table_name='schedules')
    op.drop_table('schedules')
    op.drop_index(op.f('ix_members_trainer_id'), table_name='members')
    op.drop_index('ix_members_gym_status', table_name='members')
    op.drop_index(op.f('ix_members_gym_id'), table_name='members')
    op.drop_table('members')
    op.drop_index(op.f('ix_equipment_events_gym_id'), table_name='equipment_events')
    op.drop_index(op.f('ix_equipment_events_equipment_id'), table_name='equipment_events')
    op.drop_table('equipment_events')
    op.drop_index(op.f('ix_equipment_gym_id'), table_name='equipment')
    op.drop_table('equipment')
    op.drop_index(op.f('ix_employees_gym_id'), table_name='employees')
    op.drop_table('employees')
    op.drop_index(op.f('ix_rooms_gym_id'), table_name='rooms')
    op.drop_table('rooms')
    op.drop_index(op.f('ix_membership_plans_gym_id'), table_name='membership_plans')
    op.drop_table('membership_plans')
    op.drop_index(op.f('ix_classes_gym_id'), table_name='classes')
    op.drop_table('classes')
