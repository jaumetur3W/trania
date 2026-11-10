"""Datos de DESARROLLO reproducibles: un gimnasio con administrador, entrenadores y socios.

`python -m app.cli reset-dev-data --yes` borra TODOS los datos (conserva solo las cuentas SUPERADMIN y el
catálogo de ejercicios) y crea el conjunto de abajo. Se niega a ejecutarse con TRANIA_ENV=production.
Las contraseñas son públicas y solo valen para desarrollo local.
"""
from datetime import date

from sqlalchemy import select, text

from app.core.config import get_settings
from app.core.permissions import Role
from app.core.security import hash_password
from app.models import Employee, Gym, Member, Membership, MembershipPlan, User
from app.models import Role as RoleModel
from app.modules.members.router import new_access_code
from app.modules.memberships.logic import end_date_for
from app.seed import seed_global_exercises

GYM_NAME, GYM_SLUG, DOMAIN = "TranIA Gym", "trania-gym", "traniagym.com"
ADMIN = ("admin", "Admin", "Gimnasio", "adminadmin123")
TRAINERS = [("valentina", "Valentina", "Ruiz"), ("sebastian", "Sebastián", "Mora")]
MEMBERS = [("carolina", "Carolina", "Vega"), ("fernando", "Fernando", "Gil"), ("gabriela", "Gabriela", "Soto"),
           ("mariano", "Mariano", "Prieto"), ("santiago", "Santiago", "Ortega"), ("patricia", "Patricia", "Lara")]


def reset_dev_data(db) -> dict:
    if get_settings().env == "production":
        raise SystemExit("Operación prohibida en producción")
    role_ids = {r.name: r.id for r in db.scalars(select(RoleModel))}
    keep = [dict(id=u.id, role_id=u.role_id, email=u.email, password_hash=u.password_hash, first_name=u.first_name,
                 last_name=u.last_name) for u in db.scalars(select(User).where(User.gym_id.is_(None), User.deleted_at.is_(None),
                                                                              User.role_id == role_ids[Role.SUPERADMIN.value]))]
    db.execute(text("TRUNCATE audit_logs, users, gyms CASCADE"))
    db.commit()
    seed_global_exercises(db)
    for k in keep:
        db.add(User(**k))
    gym = Gym(name=GYM_NAME, slug=GYM_SLUG, city="Madrid", country="ES", email=f"info@{DOMAIN}")
    db.add(gym)
    db.flush()

    def user(name, first, last, role, password):
        u = User(gym_id=gym.id, role_id=role_ids[role.value], email=f"{name}@{DOMAIN}", password_hash=hash_password(password),
                 first_name=first, last_name=last)
        db.add(u)
        db.flush()
        return u

    user(ADMIN[0], ADMIN[1], ADMIN[2], Role.ADMIN, ADMIN[3])
    for name, first, last in TRAINERS:
        u = user(name, first, last, Role.TRAINER, name * 2)
        db.add(Employee(gym_id=gym.id, user_id=u.id, first_name=first, last_name=last, email=u.email,
                        is_trainer=True, job_title="Entrenador/a"))
    plan = MembershipPlan(gym_id=gym.id, name="Mensual", price_cents=3500, duration_days=30, category="access")
    db.add(plan)
    db.flush()
    today = date.today()
    for name, first, last in MEMBERS:
        u = user(name, first, last, Role.MEMBER, name * 2)
        m = Member(gym_id=gym.id, user_id=u.id, first_name=first, last_name=last, email=u.email, access_code=new_access_code())
        db.add(m)
        db.flush()
        db.add(Membership(gym_id=gym.id, member_id=m.id, plan_id=plan.id, category="access", start_date=today,
                          end_date=end_date_for(today, plan.duration_days), price_cents=plan.price_cents, currency=plan.currency))
    db.commit()
    return {"gym": GYM_NAME, "domain": DOMAIN, "kept_superadmins": len(keep)}
