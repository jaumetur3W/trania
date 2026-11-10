from sqlalchemy import text

from app.core.permissions import ROLE_PERMISSIONS, Role


def test_liveness(client):
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_readiness_checks_database(client):
    r = client.get("/health/ready")
    assert r.status_code == 200 and r.json()["database"] == "ok"


def test_db_rbac_seed_matches_code(db):
    rows = db.execute(
        text("SELECT r.name, p.code FROM role_permissions rp "
             "JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id")
    ).all()
    in_db: dict[str, set[str]] = {r.value: set() for r in Role}
    for role, code in rows:
        in_db[role].add(code)
    in_code = {r.value: {p.value for p in perms} for r, perms in ROLE_PERMISSIONS.items()}
    assert in_db == in_code
