import os
import socket


def _detect_test_db_url() -> str:
    if "TRANIA_TEST_DATABASE_URL" in os.environ:
        return os.environ["TRANIA_TEST_DATABASE_URL"]
    for port in (5432, 5433):
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
                s.settimeout(0.5)
                if s.connect_ex(("127.0.0.1", port)) == 0:
                    return f"postgresql+psycopg://trania:trania_dev_pw@127.0.0.1:{port}/trania_test_p5"
        except Exception:
            pass
    return "postgresql+psycopg://trania:trania_dev_pw@127.0.0.1:5432/trania_test_p5"


# Debe fijarse ANTES de importar la app.
os.environ["TRANIA_ENV"] = "test"
os.environ["TRANIA_DATABASE_URL"] = _detect_test_db_url()
import tempfile  # noqa: E402

os.environ["TRANIA_MEDIA_DIR"] = tempfile.mkdtemp(prefix="trania-test-media-")
os.environ["TRANIA_JWT_SECRET"] = "test-secret-test-secret-test-secret-123456"

from pathlib import Path  # noqa: E402

import pytest  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select, text  # noqa: E402

from alembic import command  # noqa: E402
from app.core.db import _session_factory, get_engine  # noqa: E402
from app.core.permissions import Role  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Gym, User  # noqa: E402
from app.models import Role as RoleModel  # noqa: E402
from app.seed import seed_global_exercises  # noqa: E402

PASSWORD = "correct-horse-battery"


@pytest.fixture(scope="session", autouse=True)
def migrated_db():
    """Reconstruye el esquema desde cero con las migraciones (así también se prueban)."""
    backend_dir = Path(__file__).resolve().parent.parent
    ini_path = backend_dir / "alembic.ini"
    cfg = Config(str(ini_path))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    # Los datos que dejó la ejecución anterior pueden impedir bajar el esquema (p. ej. un usuario con fichas en dos
    # gimnasios choca con el índice único global que recrea el downgrade de 0016): se vacía antes de migrar.
    with get_engine().begin() as conn:
        if conn.execute(text("SELECT to_regclass('public.users') IS NOT NULL")).scalar():
            conn.execute(text("TRUNCATE audit_logs, users, gyms CASCADE"))
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    yield
    get_engine().dispose()


@pytest.fixture(autouse=True)
def clean_tables(migrated_db):
    with get_engine().begin() as conn:
        conn.execute(text("TRUNCATE audit_logs, users, gyms, revoked_tokens CASCADE"))
    with _session_factory()() as session:  # el CASCADE vacía también el catálogo global: se vuelve a sembrar
        seed_global_exercises(session)


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def db():
    with _session_factory()() as session:
        yield session


@pytest.fixture
def make_gym(db):
    def _make(slug="gym-a", name="Gym A", **kw) -> Gym:
        gym = Gym(slug=slug, name=name, **kw)
        db.add(gym)
        db.commit()
        return gym

    return _make


@pytest.fixture
def make_user(db):
    def _make(email, role: Role, gym=None, password=PASSWORD, **kw) -> User:
        role_id = db.scalar(select(RoleModel.id).where(RoleModel.name == role.value))
        user = User(
            email=email, role_id=role_id, gym_id=gym.id if gym else None,
            password_hash=hash_password(password),
            first_name=kw.pop("first_name", "Nombre"), last_name=kw.pop("last_name", "Apellido"),
            **kw,
        )
        db.add(user)
        db.commit()
        return user

    return _make


@pytest.fixture
def auth(client):
    """auth(email) -> cabeceras Authorization tras login real por la API."""

    def _auth(email: str, password: str = PASSWORD) -> dict[str, str]:
        r = client.post("/auth/login", data={"username": email, "password": password})
        assert r.status_code == 200, r.text
        return {"Authorization": f"Bearer {r.json()['access_token']}"}

    return _auth


@pytest.fixture
def world(make_gym, make_user, auth):
    """Dos gimnasios; admin A, trainer A, socio-usuario A; admin B; superadmin."""
    a = make_gym("gym-a", "A", plan_tier="pro")
    b = make_gym("gym-b", "B", plan_tier="pro")
    users = {
        "admin": make_user("admin-a@example.com", Role.ADMIN, a),
        "trainer": make_user("trainer-a@example.com", Role.TRAINER, a),
        "member": make_user("member-a@example.com", Role.MEMBER, a),
        "admin_b": make_user("admin-b@example.com", Role.ADMIN, b),
        "root": make_user("root@example.com", Role.SUPERADMIN),
    }
    h = {k: auth(u.email) for k, u in users.items()}
    return type("World", (), {"a": a, "b": b, "users": users, "h": h})


@pytest.fixture(autouse=True)
def _fresh_settings_and_limiter():
    """Los tests de seguridad modifican la config en caché: se restaura tras cada test."""
    from app.core.config import get_settings
    from app.core.rate_limit import login_limiter

    get_settings.cache_clear()
    login_limiter.clear()
    yield
    get_settings.cache_clear()
    login_limiter.clear()
