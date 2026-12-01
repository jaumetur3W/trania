"""Segundo gimnasio de DEMOSTRACIÓN y un socio que está en los dos: «entre semana en Valencia, el finde en el pueblo».

    python scripts/seed_second_gym.py            # con la API en marcha (http://127.0.0.1:8000)

Requiere haber ejecutado antes seed_showcase_gym.py y seed_demo_profiles.py (Olympia Fitness Club y Sergio Navarro).

- Crea «Requena Fit Club» (pueblo de Valencia, plan Pro) con marca verde, administrador, 2 entrenadores generales, tarifas,
  salas, clases y ~12 socios.
- Sergio Navarro pasa a ser también socio de Requena: una cuenta, DOS fichas de socio y DOS mensualidades a la vez
  (cada gimnasio le cobra la suya). Entre semana entrena en Olympia (Valencia) y el fin de semana en Requena, con su
  propio perfil, rutina e historial en cada uno. Al terminar deja Olympia como gimnasio activo.

Idempotente. Datos ficticios, solo para desarrollo/demostración; no se ejecuta en producción.
"""
import argparse
import os
import random
import sys
from datetime import UTC, datetime, timedelta

import httpx
from seed_demo_gyms import NOW, TODAY, ascii_, fill_gym, saas_billing
from seed_showcase_gym import ShowcaseDemo
from sqlalchemy import select, text

from app.core.config import get_settings
from app.core.db import _session_factory
from app.core.permissions import Role
from app.core.security import hash_password
from app.models import (
    AccessLog,
    Attendance,
    Booking,
    Employee,
    Gym,
    GymBranding,
    Member,
    Membership,
    MembershipPlan,
    Payment,
    Schedule,
    User,
)
from app.models import Role as RoleModel
from app.modules.members.router import new_access_code

PASSWORD = os.environ.get("TRANIA_DEMO_PASSWORD", "RequenaDemo2026")  # >= 12 caracteres
SLUG, DOMAIN = "requena-fit-club", "requenafit.es"
SHARED_EMAIL = "sergio@olympiafc.es"  # contraseña de Olympia: OlympiaDemo2026 (es el mismo usuario en los dos gimnasios)
SHARED_PASSWORD = os.environ.get("TRANIA_DEMO_PASSWORD", "OlympiaDemo2026")
TRAINERS = [("Vicente", "Alcaide", ["fuerza", "funcional"], "Entrenador"), ("Pilar", "Gómez", ["yoga", "pilates", "zumba"], "Instructora de clases")]
# Su perfil en Requena: dos días de fin de semana, mantenimiento con máquinas y mancuernas
WEEKEND = dict(user="sergio", first="Sergio", last="Navarro", sex="male", goal="maintenance", level="intermediate", days=2, minutes=60,
               weekdays=(5, 6), weeks=3, kg=0.75, limits=["elbow"], limits_note="Epicondilitis en el codo derecho.",
               equip=["dumbbell", "machine", "cable", "bench", "bodyweight"], height=180, weight=92.5, bf=26.0, trend=-0.3, health=False,
               history="Los fines de semana entrena en el gimnasio del pueblo, con algo menos de material.")


def build_gym(db, rng: random.Random) -> Gym:
    role_ids = {r.name: r.id for r in db.scalars(select(RoleModel))}
    gym = Gym(name="Requena Fit Club", slug=SLUG, legal_name="Requena Fit Club C.B.", tax_id="E46123456", email=f"info@{DOMAIN}", phone="962 555 021",
              address="Avenida Arrabal 14", city="Requena", country="ES", plan_tier="pro", plan_price_cents=4900, online_payments_enabled=True)
    db.add(gym)
    db.flush()
    db.add(GymBranding(gym_id=gym.id, name=gym.name, short_name="Requena Fit", welcome_title="Tu gimnasio de pueblo, con tecnología de ciudad",
                       welcome_subtitle="Entrena el fin de semana sin perder tu progreso.", primary_color="#2ECC71", secondary_color="#1ABC9C",
                       accent_color="#2ECC71", background_color="#0D1511", surface_color="#15211A", surface_raised_color="#1C2C23",
                       border_color="#2A3F32", text_primary_color="#F2F8F4", text_secondary_color="#93A89B", button_primary_color="#2ECC71",
                       button_primary_text_color="#0D1511", is_active=True))
    admin = User(gym_id=gym.id, role_id=role_ids[Role.ADMIN.value], email=f"admin@{DOMAIN}", password_hash=hash_password(PASSWORD),
                 first_name="Rosa", last_name="Requena")
    db.add(admin)
    for first, last, spec, title in TRAINERS:
        u = User(gym_id=gym.id, role_id=role_ids[Role.TRAINER.value], email=f"{ascii_(first)}@{DOMAIN}", password_hash=hash_password(PASSWORD),
                 first_name=first, last_name=last)
        db.add(u)
        db.flush()
        db.add(Employee(gym_id=gym.id, user_id=u.id, first_name=first, last_name=last, email=u.email, job_title=title, is_trainer=True,
                        specialties=spec, hired_at=TODAY - timedelta(days=rng.randint(200, 700))))
    db.flush()
    report = fill_gym(db, gym, role_ids, rng, DOMAIN, n_members=12, admin=admin)
    db.execute(text("update members set trainer_id = null where gym_id = :g"), {"g": gym.id})  # entrenadores generales
    saas_billing(db, gym, rng, [("free", "pro", "upgrade")])
    db.commit()
    print(f"[gimnasio] Requena Fit Club creado: {report}")
    return gym


def link_member(db, rng: random.Random, gym: Gym) -> None:
    """Sergio (ya socio de Olympia) se hace también socio de Requena: segunda ficha y segunda mensualidad."""
    user = db.scalar(select(User).where(User.email == SHARED_EMAIL))
    if user is None:
        sys.exit("No existe sergio@olympiafc.es: ejecuta antes seed_showcase_gym.py y seed_demo_profiles.py")
    if db.scalar(select(Member.id).where(Member.user_id == user.id, Member.gym_id == gym.id)):
        print("[socio] Sergio ya es socio de Requena")
        return
    joined = TODAY - timedelta(days=24)
    m = Member(gym_id=gym.id, user_id=user.id, first_name=user.first_name, last_name=user.last_name, email=user.email, phone="655 123 987", sex="male",
               birth_date=datetime(1986, 5, 17).date(), status="active", joined_at=joined, access_code=new_access_code(),
               notes="Socio también de Olympia (Valencia): aquí entrena el fin de semana.")
    db.add(m)
    db.flush()
    plan = db.scalar(select(MembershipPlan).where(MembershipPlan.gym_id == gym.id, MembershipPlan.name == "Mensual"))
    ms = Membership(gym_id=gym.id, member_id=m.id, plan_id=plan.id, category=plan.category, start_date=joined,
                    end_date=joined + timedelta(days=plan.duration_days - 1), price_cents=plan.price_cents, currency=gym.currency)
    db.add(ms)
    db.flush()
    db.add(Payment(gym_id=gym.id, member_id=m.id, membership_id=ms.id, amount_cents=plan.price_cents, currency=gym.currency, method="card",
                   status="paid", concept=f"Cuota {plan.name}", paid_at=datetime.combine(joined, datetime.min.time(), UTC) + timedelta(hours=11)))
    # clases y torno solo en fin de semana
    weekend = list(db.scalars(select(Schedule).where(Schedule.gym_id == gym.id, Schedule.status == "scheduled").order_by(Schedule.starts_at)))
    weekend = [s for s in weekend if s.starts_at.weekday() == 5]
    for s in rng.sample(weekend, min(3, len(weekend))):
        db.add(Booking(gym_id=gym.id, schedule_id=s.id, member_id=m.id, status="booked"))
        if s.starts_at < NOW:
            db.add(Attendance(gym_id=gym.id, schedule_id=s.id, member_id=m.id, checked_in_at=s.starts_at + timedelta(minutes=-3)))
    for back in range(1, 25):
        day = TODAY - timedelta(days=back)
        if day.weekday() in (5, 6):
            db.add(AccessLog(gym_id=gym.id, member_id=m.id, direction="in", result="granted", method="qr",
                             created_at=datetime.combine(day, datetime.min.time(), UTC) + timedelta(hours=10, minutes=rng.randint(0, 40))))
    db.commit()
    print("[socio] Sergio Navarro ya es socio de Olympia (Valencia) y de Requena Fit Club")


def weekend_training(base: str) -> None:
    """Sergio entra, pasa a Requena, entrena con su propio perfil/rutina de fin de semana y vuelve a Olympia."""
    with _session_factory()() as db:
        gid = db.scalar(select(Gym.id).where(Gym.slug == SLUG))
        olympia = db.scalar(select(Gym.id).where(Gym.slug == "olympia-fitness-club"))
    with httpx.Client(base_url=base, timeout=30) as http:
        tok = http.post("/auth/login", data={"username": SHARED_EMAIL, "password": SHARED_PASSWORD}).json()["access_token"]
        http.headers["Authorization"] = f"Bearer {tok}"
        r = http.post(f"/me/gyms/{gid}/switch")
        assert r.status_code == 200, r.text
        d = ShowcaseDemo(base, WEEKEND)
        d.email, d.password = SHARED_EMAIL, SHARED_PASSWORD
        d.account()
        if d.has_history:
            print("[fin de semana] Sergio ya tenía entrenos en Requena")
        else:
            sessions = d.profile_and_plan()
            dates = d.session_dates()
            for i, when in enumerate(dates):
                d.workout(sessions[i % len(sessions)], when)
            d.body()
            d.recovery()
            print(f"[fin de semana] Sergio en Requena: {len(dates)} entrenos de fin de semana")
        r = http.post(f"/me/gyms/{olympia}/switch")  # vuelve a su gimnasio de diario
        assert r.status_code == 200, r.text
        print("[fin de semana] gimnasio activo: Olympia (Valencia)")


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
    rng = random.Random(77)
    with _session_factory()() as db:
        gym = db.scalar(select(Gym).where(Gym.slug == SLUG)) or build_gym(db, rng)
        link_member(db, rng, gym)
    weekend_training(a.base_url)
    print(f"\nAdmin Requena: admin@{DOMAIN} / {PASSWORD}  ·  Entrenadores: vicente@{DOMAIN}, pilar@{DOMAIN} / {PASSWORD}")
    print(f"Socio en los dos gimnasios: {SHARED_EMAIL} / {SHARED_PASSWORD}  (Sergio Navarro)")


if __name__ == "__main__":
    main()
