"""Dos perfiles de DEMOSTRACIÓN con ~1 mes de uso de la app (requiere la API en marcha).

    python scripts/seed_demo_profiles.py            # API en http://127.0.0.1:8000

1. Andrea Vidal  — cuenta INDEPENDIENTE (entrena por su cuenta, sin gimnasio): fuerza en casa con mancuernas.
2. Sergio Navarro — socio de «Olympia Fitness Club» (necesita haber ejecutado seed_showcase_gym.py): pérdida de grasa,
   nivel intermedio, 4 días/semana, con limitación de codo.

Todo pasa por la API real, igual que seed_demo_user.py. Idempotente: si la cuenta ya existe no se toca.
"""
import argparse
import os
import sys
from datetime import date, timedelta

import httpx
from seed_demo_gyms import TODAY
from seed_demo_user import Demo
from seed_showcase_gym import DOMAIN, PASSWORD, ShowcaseDemo
from sqlalchemy import select, text

from app.core.config import get_settings
from app.core.db import _session_factory
from app.core.legal import LEGAL_VERSION
from app.core.permissions import Role
from app.core.security import hash_password
from app.models import Gym, Member, Membership, MembershipPlan, Payment, User
from app.models import Role as RoleModel
from app.modules.members.router import new_access_code

PERSONAL_PASSWORD = os.environ.get("TRANIA_DEMO_PASSWORD", "PerfilDemo2026")
ALL = ["barbell", "dumbbell", "machine", "cable", "bench", "rack", "bodyweight"]

PERSONAL = dict(
    user="andrea", email="andrea.vidal@demo-trania.com", first="Andrea", last="Vidal", sex="female",
    goal="strength", level="intermediate", days=3, minutes=50, weekdays=(0, 2, 4), weeks=4, kg=0.55, limits=[],
    equip=["dumbbell", "bench", "bodyweight"], height=167, weight=63.5, bf=25.0, trend=0.2, health=True,
    history="Entrena en casa con mancuernas y un banco. Quiere ganar fuerza de forma progresiva.")
GYM_MEMBER = dict(
    user="sergio", first="Sergio", last="Navarro", sex="male", born=1986, trainer=None, plan="Mensual",
    goal="fat_loss", level="intermediate", days=4, minutes=50, weekdays=(0, 1, 3, 4), weeks=4, kg=0.8, limits=["elbow"],
    limits_note="Epicondilitis en el codo derecho: evita extensiones pesadas de tríceps.", equip=ALL, height=180, weight=94.0, bf=27.5, trend=-0.6,
    health=True, history="Vuelve a entrenar tras un año parado. Quiere perder 8 kg de grasa en 3 meses.",
    note="1 mes en el club: definición con limitación de codo.")


class PersonalDemo(ShowcaseDemo):
    """Cuenta independiente: se registra (sin gimnasio) en vez de entrar con un socio existente."""

    def account(self) -> None:
        f = self.f
        r = self.http.post("/auth/register", json={"email": self.email, "password": self.password, "first_name": f["first"], "last_name": f["last"],
                                                   "account_type": "independent", "accept_terms": True, "terms_version": LEGAL_VERSION})
        if r.status_code == 409:
            print(f"[personal] {self.email} ya existe: se omite")
            raise SystemExit(0)
        if r.status_code != 201:
            sys.exit(f"Registro → {r.status_code}: {r.text[:300]}")
        tok = self.http.post("/auth/login", data={"username": self.email, "password": self.password}).json()["access_token"]
        self.http.headers["Authorization"] = f"Bearer {tok}"
        with _session_factory()() as db:
            self.member_id = db.execute(text("select m.id from members m join users u on u.id=m.user_id and m.gym_id=u.gym_id where u.email=:e"), {"e": self.email.lower()}).scalar_one()


def create_gym_member(f: dict) -> bool:
    """Alta del socio de Olympia con 1 mes de membresía pagada. Devuelve False si ya existía."""
    email = f"{f['user']}@{DOMAIN}"
    with _session_factory()() as db:
        gym = db.scalar(select(Gym).where(Gym.slug == "olympia-fitness-club"))
        if gym is None:
            sys.exit("No existe Olympia Fitness Club: ejecuta antes scripts/seed_showcase_gym.py")
        if db.scalar(select(User.id).where(User.email == email)):
            return False
        role_id = db.scalar(select(RoleModel.id).where(RoleModel.name == Role.MEMBER.value))
        u = User(gym_id=gym.id, role_id=role_id, email=email, password_hash=hash_password(PASSWORD), first_name=f["first"], last_name=f["last"])
        db.add(u)
        db.flush()
        joined = TODAY - timedelta(days=29)
        m = Member(gym_id=gym.id, user_id=u.id, first_name=f["first"], last_name=f["last"], email=email, phone="655 123 987", sex=f["sex"],
                   birth_date=date(f["born"], 5, 17), status="active", joined_at=joined, access_code=new_access_code(), notes=f["note"],
                   trainer_id=None, emergency_contact="Familiar · 600 987 654")
        db.add(m)
        db.flush()
        plan = db.scalar(select(MembershipPlan).where(MembershipPlan.gym_id == gym.id, MembershipPlan.name == f["plan"]))
        ms = Membership(gym_id=gym.id, member_id=m.id, plan_id=plan.id, category=plan.category, start_date=joined,
                        end_date=joined + timedelta(days=plan.duration_days - 1), price_cents=plan.price_cents, currency=gym.currency)
        db.add(ms)
        db.flush()
        db.add(Payment(gym_id=gym.id, member_id=m.id, membership_id=ms.id, amount_cents=plan.price_cents, currency=gym.currency, method="card",
                       status="paid", concept=f"Cuota {plan.name}", paid_at=ms.created_at))
        db.commit()
    return True


def run(d: Demo, label: str, f: dict) -> None:
    d.account()
    sessions = d.profile_and_plan()
    dates = d.session_dates()
    for i, when in enumerate(dates):
        d.workout(sessions[i % len(sessions)], when)
    d.body()
    d.recovery()
    if f["health"]:
        d.health()
    print(f"[{label}] {d.email}: {len(dates)} entrenos en {f['weeks']} semanas · {f['goal']}/{f['level']}")


def main() -> None:
    if get_settings().env == "production" and os.environ.get("TRANIA_DEMO_ALLOW_PROD") != "1":
        sys.exit("Operación prohibida en producción (solo añade datos; confirma con TRANIA_DEMO_ALLOW_PROD=1 y TRANIA_DEMO_PASSWORD)")
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="http://127.0.0.1:8000")
    a = ap.parse_args()
    try:
        httpx.get(f"{a.base_url}/health", timeout=5).raise_for_status()
    except Exception as exc:  # noqa: BLE001
        sys.exit(f"La API no responde en {a.base_url} ({exc})")

    p = PersonalDemo(a.base_url, PERSONAL)
    p.email, p.password = PERSONAL["email"], PERSONAL_PASSWORD
    try:
        run(p, "independiente", PERSONAL)
    except SystemExit as e:
        if e.code not in (0, None):
            raise

    if create_gym_member(GYM_MEMBER):
        g = ShowcaseDemo(a.base_url, GYM_MEMBER)
        run(g, "olympia", GYM_MEMBER)
    else:
        print("[olympia] sergio ya existe: se omite")
    print(f"\nIndependiente: {PERSONAL['email']} / {PERSONAL_PASSWORD}  (Andrea Vidal, entrena por su cuenta)")
    print(f"Socio Olympia: {GYM_MEMBER['user']}@{DOMAIN} / {PASSWORD}  (Sergio Navarro)")


if __name__ == "__main__":
    main()
