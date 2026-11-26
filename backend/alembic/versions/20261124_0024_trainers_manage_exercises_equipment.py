"""trainers can manage exercises; new equipment:manage permission (ADMIN, TRAINER)

Revision ID: 0024
Revises: 0023
Create Date: 2026-11-24 10:00:00.000000
"""
import sqlalchemy as sa
from alembic import op

revision = "0024"
down_revision = "0023"
branch_labels = None
depends_on = None

_GRANTS = {
    "SUPERADMIN": ["equipment:manage"],
    "ADMIN": ["equipment:manage"],
    "TRAINER": ["equipment:manage", "exercises:manage"],
}


def upgrade() -> None:
    bind = op.get_bind()
    bind.execute(sa.text("INSERT INTO permissions (code) VALUES ('equipment:manage') ON CONFLICT DO NOTHING"))
    for role, codes in _GRANTS.items():
        for code in codes:
            bind.execute(sa.text(
                "INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p "
                "WHERE r.name = :r AND p.code = :c ON CONFLICT DO NOTHING"), {"r": role, "c": code})


def downgrade() -> None:
    bind = op.get_bind()
    bind.execute(sa.text("DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code='equipment:manage')"))
    bind.execute(sa.text("DELETE FROM permissions WHERE code='equipment:manage'"))
    bind.execute(sa.text("DELETE FROM role_permissions WHERE role_id=(SELECT id FROM roles WHERE name='TRAINER') "
                         "AND permission_id=(SELECT id FROM permissions WHERE code='exercises:manage')"))
