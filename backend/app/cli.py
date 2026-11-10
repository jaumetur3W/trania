"""CLI de administración: `python -m app.cli create-superadmin`.

La contraseña se lee de TRANIA_SUPERADMIN_PASSWORD o se pide por terminal (nunca por argumento).
"""
import argparse
import getpass
import os
import sys

from sqlalchemy import func, select

from app.core.db import _session_factory
from app.core.permissions import Role
from app.core.security import hash_password
from app.models import Role as RoleModel
from app.models import User
from app.modules.users.schemas import PASSWORD_MIN


def create_superadmin(email: str, password: str, first_name: str, last_name: str) -> None:
    if len(password) < PASSWORD_MIN:
        sys.exit(f"La contraseña debe tener al menos {PASSWORD_MIN} caracteres")
    with _session_factory()() as db:
        if db.scalar(select(User.id).where(func.lower(User.email) == email.lower(),
                                           User.deleted_at.is_(None))):
            sys.exit("Ya existe un usuario con ese email")
        role_id = db.scalar(select(RoleModel.id).where(RoleModel.name == Role.SUPERADMIN.value))
        db.add(User(role_id=role_id, email=email.lower(), password_hash=hash_password(password),
                    first_name=first_name, last_name=last_name))
        db.commit()
    print(f"SUPERADMIN {email} creado")


def main() -> None:
    parser = argparse.ArgumentParser(prog="trania")
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("seed-exercises", help="Siembra/actualiza el catálogo global de ejercicios")
    rd = sub.add_parser("reset-dev-data", help="BORRA todos los datos y crea el gimnasio de desarrollo")
    rd.add_argument("--yes", action="store_true", help="confirma el borrado")
    sa = sub.add_parser("create-superadmin")
    sa.add_argument("--email", required=True)
    sa.add_argument("--first-name", default="Super")
    sa.add_argument("--last-name", default="Admin")
    args = parser.parse_args()
    if args.cmd == "seed-exercises":
        from app.seed import seed_global_exercises

        with _session_factory()() as db:
            created, updated = seed_global_exercises(db)
        print(f"Ejercicios: {created} creados, {updated} actualizados")
        return
    if args.cmd == "reset-dev-data":
        if not args.yes:
            sys.exit("Esto borra todos los datos. Repite con --yes para confirmar.")
        from app.dev_seed import reset_dev_data

        with _session_factory()() as db:
            print(reset_dev_data(db))
        return
    password = os.environ.get("TRANIA_SUPERADMIN_PASSWORD") or getpass.getpass("Contraseña: ")
    create_superadmin(args.email, password, args.first_name, args.last_name)


if __name__ == "__main__":
    main()
