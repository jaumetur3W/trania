"""Gimnasio de PRESENTACIÓN: «Olympia Fitness Club», con TODAS las funcionalidades de TranIA pobladas.

    # con la API en marcha (por defecto http://127.0.0.1:8000)
    python scripts/seed_showcase_gym.py

Qué crea (datos ficticios, solo para desarrollo/demostración; se niega a ejecutarse en producción):
- Gimnasio Elite con marca propia (White Label), tarifas, salas, equipos (alguno averiado), clases con reservas y
  asistencia, accesos al torno, pagos con facturas, cobros pendientes, conciliación bancaria, auditoría y suscripción SaaS.
- Administrador, 4 entrenadores generales (dan las clases; no tienen socios asignados) y una recepcionista.
- ~40 socios con 6-8 meses de historial + 8 socios «protagonistas» con cuenta propia y perfiles muy distintos.
- A los protagonistas se les genera, a través de la API real (reglas, marcas personales, recomendaciones, auditoría),
  perfil deportivo, rutina, ~6 semanas de entrenos, medidas corporales, recuperación, salud sincronizada y nutrición.
- Un entrenador prepara la rutina de un socio nuevo; un socio propone un ejercicio propio.

Idempotente: si el gimnasio ya existe no lo duplica; solo completa el entrenamiento de quien aún no tenga.
Las credenciales se imprimen al final. Contraseña común de la demo: ver PASSWORD.
"""
import argparse
import os
import random
import sys
from datetime import UTC, date, datetime, timedelta

import httpx
from seed_demo_gyms import NOW, TODAY, ascii_, fill_gym, saas_billing
from seed_demo_user import Demo, base_kg, round_kg
from sqlalchemy import func, select, text

from app.core import audit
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

GYM_NAME, SLUG, DOMAIN = "Olympia Fitness Club", "olympia-fitness-club", "olympiafc.es"
PASSWORD = os.environ.get("TRANIA_DEMO_PASSWORD", "OlympiaDemo2026")  # >= 12 caracteres; en un servidor real, pásala por entorno
ADMIN_EMAIL = f"admin@{DOMAIN}"

# nombre, apellidos, especialidades, puesto, horario (día 0=lunes, desde-hasta)
TRAINERS = [
    ("Carlos", "Mendoza", ["fuerza", "powerlifting", "hipertrofia"], "Jefe de entrenadores", [0, 1, 2, 3, 4], "07:00", "15:00"),
    ("Laura", "Benítez", ["pérdida de grasa", "nutrición", "HIIT"], "Entrenadora personal", [0, 1, 2, 3, 4], "12:00", "20:00"),
    ("Álex", "Roig", ["readaptación", "movilidad", "yoga"], "Readaptador deportivo", [1, 2, 3, 4, 5], "09:00", "17:00"),
    ("Nerea", "Campos", ["spinning", "zumba", "boxeo"], "Instructora de clases dirigidas", [0, 2, 3, 4, 5], "16:00", "22:00"),
]

# Socios protagonistas: cada uno enseña una parte distinta de la app. `kg` escala las cargas de partida (Demo.base_kg).
FEATURED = [
    dict(user="lucas", first="Lucas", last="Herrera", sex="male", born=1996, trainer=0, plan="Anual", months=7,
         goal="hypertrophy", level="intermediate", days=4, minutes=60, weekdays=(0, 1, 3, 4), weeks=6, kg=1.0, limits=[],
         equip=["barbell", "dumbbell", "machine", "cable", "bench", "rack", "bodyweight"], height=178, weight=79.2, bf=17.8,
         history="Entreno con pesas desde hace 2 años. Objetivo: ganar masa muscular limpia.", health=True, custom=True,
         note="Socio estrella de la demo: todo activado (salud, nutrición, recuperación)."),
    dict(user="marta", first="Marta", last="Quintana", sex="female", born=1991, trainer=1, plan="Trimestral", months=3,
         goal="fat_loss", level="beginner", days=3, minutes=45, weekdays=(0, 2, 4), weeks=6, kg=0.45, limits=["knee"],
         equip=["dumbbell", "machine", "cable", "bench", "bodyweight"], height=165, weight=72.5, bf=31.0, trend=-0.55,
         history="Sedentaria hasta hace poco. Quiere perder grasa cuidando la rodilla.", health=True, limits_note="Molestia leve en la rodilla derecha.",
         note="Principiante con limitación de rodilla: la rutina evita ejercicios que la castigan."),
    dict(user="daniel", first="Daniel", last="Cortés", sex="male", born=1988, trainer=0, plan="Anual", months=8,
         goal="strength", level="advanced", days=5, minutes=90, weekdays=(0, 1, 2, 4, 5), weeks=6, kg=1.35, limits=[],
         equip=["barbell", "dumbbell", "machine", "cable", "bench", "rack", "bodyweight"], height=183, weight=92.0, bf=15.0,
         history="Powerlifter amateur, 8 años. Compite en 3 meses.", health=False, note="Avanzado de fuerza: progresión de cargas y 1RM."),
    dict(user="sofia", first="Sofía", last="Linares", sex="female", born=1979, trainer=2, plan="Mensual", months=2,
         goal="reconditioning", level="beginner", days=3, minutes=50, weekdays=(1, 3, 5), weeks=5, kg=0.4, limits=["lower_back", "shoulder"],
         equip=["dumbbell", "machine", "cable", "bodyweight"], height=168, weight=64.0, bf=27.0, trend=0.0,
         history="Vuelve tras una lesión lumbar. Readaptación guiada.", health=True, limits_note="Protusión L5-S1 y hombro izquierdo operado.",
         note="Readaptación: limitaciones lumbar y hombro."),
    dict(user="pablo", first="Pablo", last="Arjona", sex="male", born=1984, trainer=1, plan="Mensual", months=5,
         goal="maintenance", level="intermediate", days=3, minutes=45, weekdays=(0, 2, 5), weeks=6, kg=0.85, limits=[],
         equip=["dumbbell", "bench", "bodyweight"], height=175, weight=81.0, bf=20.0, trend=0.0,
         history="Entreno poco material, a ratos. Quiere mantenerse en forma.", health=False, note="Mantenimiento con poco material (mancuernas y peso corporal)."),
    dict(user="irene", first="Irene", last="Solís", sex="female", born=1999, trainer=0, plan="Trimestral", months=4,
         goal="hypertrophy", level="intermediate", days=4, minutes=60, weekdays=(0, 1, 3, 4), weeks=6, kg=0.6, limits=[],
         equip=["barbell", "dumbbell", "machine", "cable", "bench", "rack", "bodyweight"], height=170, weight=62.0, bf=24.0, trend=0.25,
         history="Hace glúteo y tren inferior. Sube cargas cada semana.", health=True, note="Hipertrofia femenina con progresión sostenida."),
    dict(user="javier", first="Javier", last="Roca", sex="male", born=2001, trainer=2, plan="Mensual", months=0,
         goal=None, note="Socio NUEVO: su entrenador le ha preparado la rutina (perfil + rutina desde el panel del entrenador), aún sin entrenos.", trainer_builds=True,
         level="beginner", days=3, minutes=60, limits=[], equip=["barbell", "dumbbell", "machine", "cable", "bench", "rack", "bodyweight"],
         height=181, weight=74.0, history="Primera vez en un gimnasio."),
    dict(user="elena", first="Elena", last="Báez", sex="female", born=1993, trainer=None, plan="Mensual", months=1, expiring=True,
         goal=None, note="Sin perfil deportivo y con la cuota a punto de vencer: sirve para hacer el alta del perfil en directo y sale en las alertas de renovación."),
]
EXTRA_PLANS = [("Mensual", 3900, 30, "access"), ("Trimestral", 10500, 90, "access"), ("Anual", 36900, 365, "access"),
               ("Clases dirigidas", 2500, 30, "classes"), ("Pase diario", 800, 1, "access")]


# ====================================================================== fase A: gimnasio y datos operativos (BD)
def build_gym(db, rng: random.Random) -> Gym:
    role_ids = {r.name: r.id for r in db.scalars(select(RoleModel))}
    gym = Gym(name=GYM_NAME, slug=SLUG, legal_name="Olympia Fitness Club S.L.", tax_id="B87654321", email=f"info@{DOMAIN}",
              phone="960 555 012", address="Calle Colón 25", city="Valencia", country="ES", plan_tier="elite", plan_price_cents=9900,
              online_payments_enabled=True)
    db.add(gym)
    db.flush()
    db.add(GymBranding(
        gym_id=gym.id, name=GYM_NAME, short_name="Olympia", welcome_title="Bienvenido a Olympia",
        welcome_subtitle="Entrena con inteligencia. Tu rutina, tu progreso, tu club.", primary_color="#FF6B2C", secondary_color="#FFB703",
        accent_color="#FF6B2C", background_color="#0E0F13", surface_color="#171A21", surface_raised_color="#20242D", border_color="#2D323D",
        text_primary_color="#F5F6F8", text_secondary_color="#9AA1AE", button_primary_color="#FF6B2C", button_primary_text_color="#0E0F13",
        is_active=True))

    def mk_user(email_name, first, last, role):
        u = User(gym_id=gym.id, role_id=role_ids[role.value], email=f"{email_name}@{DOMAIN}", password_hash=hash_password(PASSWORD),
                 first_name=first, last_name=last)
        db.add(u)
        db.flush()
        return u

    admin = mk_user("admin", "Marina", "Olympia", Role.ADMIN)
    trainers: list[Employee] = []
    for first, last, spec, title, days, start, end in TRAINERS:
        u = mk_user(ascii_(first), first, last, Role.TRAINER)
        e = Employee(gym_id=gym.id, user_id=u.id, first_name=first, last_name=last, email=u.email, phone=f"6{rng.randint(10000000, 99999999)}",
                    job_title=title, is_trainer=True, specialties=spec, hired_at=TODAY - timedelta(days=rng.randint(200, 900)),
                    work_schedule=[{"day": d, "enabled": True, "start_time": start, "end_time": end} for d in days])
        db.add(e)
        trainers.append(e)
    db.add(Employee(gym_id=gym.id, first_name="Rocío", last_name="Pardo", email=f"recepcion@{DOMAIN}", phone="910 555 013",
                    job_title="Recepcionista", is_trainer=False, hired_at=TODAY - timedelta(days=400)))
    db.flush()
    plans = {}
    for name, price, days, cat in EXTRA_PLANS:
        plans[name] = MembershipPlan(gym_id=gym.id, name=name, price_cents=price, duration_days=days, category=cat,
                                     description=f"Tarifa {name.lower()} de Olympia")
        db.add(plans[name])
    db.flush()

    # ---- socios protagonistas (con cuenta para entrar en la app)
    for f in FEATURED:
        u = mk_user(f["user"], f["first"], f["last"], Role.MEMBER)
        joined = TODAY - timedelta(days=30 * f.get("months", 0) + 3)
        m = Member(gym_id=gym.id, user_id=u.id, first_name=f["first"], last_name=f["last"], email=u.email, phone=f"6{rng.randint(10000000, 99999999)}",
                   sex=f["sex"], birth_date=date(f["born"], rng.randint(1, 12), rng.randint(1, 28)), status="active", joined_at=joined,
                   access_code=new_access_code(), trainer_id=None, notes=f["note"],
                   emergency_contact="Familiar · 600 123 456")
        db.add(m)
        db.flush()
        plan = plans[f["plan"]]
        start, prev, first_ms = joined, None, True
        while start <= TODAY:
            end = start + timedelta(days=plan.duration_days - 1)
            if f.get("expiring") and first_ms:  # la cuota actual vence en 3 días
                start, end = TODAY - timedelta(days=plan.duration_days - 4), TODAY + timedelta(days=3)
            ms = Membership(gym_id=gym.id, member_id=m.id, plan_id=plan.id, category=plan.category, start_date=start, end_date=end,
                            price_cents=plan.price_cents, currency=gym.currency, renewed_from_id=prev.id if prev else None,
                            created_at=datetime.combine(start, datetime.min.time(), UTC))
            db.add(ms)
            db.flush()
            pay = Payment(gym_id=gym.id, member_id=m.id, membership_id=ms.id, amount_cents=plan.price_cents, currency=gym.currency,
                          method=rng.choice(["card", "card", "transfer"]), status="paid", concept=f"Cuota {plan.name}",
                          paid_at=datetime.combine(start, datetime.min.time(), UTC) + timedelta(hours=10),
                          created_at=datetime.combine(start, datetime.min.time(), UTC))
            db.add(pay)
            prev, start, first_ms = ms, end + timedelta(days=1), False
            if f.get("expiring"):
                break
    db.flush()

    # ---- resto del gimnasio: reutiliza el generador de las demos operativas (socios, cobros, clases, accesos, auditoría)
    # Nota: fill_gym crea las tarifas que falten por nombre; las de Olympia ya existen y se respetan.
    report = fill_gym(db, gym, role_ids, rng, DOMAIN, n_members=40, admin=admin)
    # Los entrenadores son generales (dan las clases y atienden a cualquiera): ningún socio tiene entrenador asignado
    db.execute(text("update members set trainer_id = null where gym_id = :g"), {"g": gym.id})

    # ---- los protagonistas también reservan clases y pasan por el torno
    fmembers = list(db.scalars(select(Member).where(Member.gym_id == gym.id, Member.user_id.is_not(None), Member.status == "active")))
    scheds = list(db.scalars(select(Schedule).where(Schedule.gym_id == gym.id, Schedule.status == "scheduled")))
    for m in fmembers:
        for s in rng.sample(scheds, min(len(scheds), 8)):
            if db.scalar(select(Booking.id).where(Booking.schedule_id == s.id, Booking.member_id == m.id)):
                continue
            db.add(Booking(gym_id=gym.id, schedule_id=s.id, member_id=m.id, status="booked"))
            if s.starts_at < NOW and rng.random() < 0.85:
                db.add(Attendance(gym_id=gym.id, schedule_id=s.id, member_id=m.id, checked_in_at=s.starts_at + timedelta(minutes=rng.randint(-6, 5)),
                                  recorded_by=admin.id))
        for back in range(0, 30):
            if rng.random() < 0.55:
                t = datetime.combine(TODAY - timedelta(days=back), datetime.min.time(), UTC) + timedelta(hours=rng.choice([7, 8, 18, 19, 20]), minutes=rng.randint(0, 59))
                if t <= NOW:
                    db.add(AccessLog(gym_id=gym.id, member_id=m.id, direction="in", result="granted", method="qr", created_at=t))
    # ---- cobros pendientes y cuotas por vencer, para el panel de alertas
    for m in rng.sample([x for x in db.scalars(select(Member).where(Member.gym_id == gym.id, Member.status == "active", Member.user_id.is_(None)))], 4):
        ms = db.scalar(select(Membership).where(Membership.member_id == m.id).order_by(Membership.end_date.desc()))
        if ms:
            db.add(Payment(gym_id=gym.id, member_id=m.id, membership_id=ms.id, amount_cents=3900, currency=gym.currency, method="transfer",
                           status="pending", concept="Cuota Mensual (pendiente de transferencia)", reference=f"OLY-{rng.randint(1000, 9999)}"))
    saas_billing(db, gym, rng, [("free", "pro", "upgrade"), ("pro", "elite", "upgrade")])
    for m in fmembers:
        audit.record(db, action="member.create", entity_type="member", entity_id=m.id, actor_user_id=admin.id, gym_id=gym.id)
    db.commit()
    print(f"[A] Gimnasio creado: {report}")
    return gym


def bank_statement(base: str) -> None:
    """Importa un extracto bancario (CSV) como el admin: concilia cobros pendientes por referencia e importe."""
    with _session_factory()() as db:
        gid = db.scalar(select(Gym.id).where(Gym.slug == SLUG))
        if db.scalar(text("select count(*) from bank_transactions where gym_id=:g"), {"g": gid}):
            return
        pend = db.execute(text("select reference, amount_cents from payments where gym_id=:g and status='pending' and reference is not null"),
                          {"g": gid}).all()
        if not pend:
            return
    rows = ["fecha;importe;concepto;referencia"]
    for i, (ref, cents) in enumerate(pend[:3]):
        rows.append(f"{(TODAY - timedelta(days=i + 1)).isoformat()};{cents / 100:.2f};TRANSFERENCIA CUOTA {ref};{ref}")
    rows += [f"{(TODAY - timedelta(days=5)).isoformat()};39.00;BIZUM SOCIO SIN IDENTIFICAR;", f"{(TODAY - timedelta(days=6)).isoformat()};105.00;TRANSFERENCIA TRIMESTRAL;"]
    with httpx.Client(base_url=base, timeout=30) as http:
        tok = http.post("/auth/login", data={"username": ADMIN_EMAIL, "password": PASSWORD}).json()["access_token"]
        r = http.post("/payments/reconciliation/import", json={"csv": "\n".join(rows)}, headers={"Authorization": f"Bearer {tok}"})
        print(f"[A] Extracto bancario: {r.status_code} {r.text[:160]}")


# ====================================================================== fase B: entrenamiento por la API real
class ShowcaseDemo(Demo):
    """Igual que la demo personal, pero con un socio ya existente del gimnasio y su propio perfil."""

    def __init__(self, base: str, f: dict):
        super().__init__(base, f"{f['user']}@{DOMAIN}", PASSWORD)
        self.f = f
        self.rng = random.Random(hash(f["user"]) % 10_000 + 11)
        self.rng.seed(sum(map(ord, f["user"])))  # determinista entre ejecuciones (hash() de str no lo es)

    def account(self) -> None:
        r = self.http.post("/auth/login", data={"username": self.email, "password": self.password})
        if r.status_code != 200:
            sys.exit(f"Login {self.email} → {r.status_code}: {r.text[:200]}")
        self.http.headers["Authorization"] = f"Bearer {r.json()['access_token']}"
        with _session_factory()() as db:
            self.member_id = db.execute(text("select m.id from members m join users u on u.id=m.user_id and m.gym_id=u.gym_id where u.email=:e"),
                                        {"e": self.email}).scalar_one()  # la ficha del gimnasio ACTIVO (una cuenta puede tener varias)
            self.has_history = db.scalar(text("select count(*) from workout_logs where member_id=:m"), {"m": self.member_id}) > 0

    def profile_and_plan(self) -> list[dict]:
        f = self.f
        self.call("PUT", "/me/sport-profile", json=dict(
            goal=f["goal"], experience_level=f["level"], days_per_week=f["days"], session_minutes=f["minutes"], equipment=f["equip"],
            limitations=f["limits"], limitations_note=f.get("limits_note"), height_cm=f["height"], weight_kg=f["weight"],
            health_data_consent=True, sports_history=f["history"]))
        names = {"hypertrophy": "Hipertrofia", "strength": "Fuerza", "fat_loss": "Definición", "reconditioning": "Readaptación", "maintenance": "Mantenimiento"}
        plan = self.call("POST", "/me/workout-plans/generate", json={"name": f"{names[f['goal']]} · {f['days']} días"})
        return sorted(plan["sessions"], key=lambda s: s["day_index"])

    def session_dates(self) -> list[datetime]:
        today = datetime.now(UTC).replace(hour=18, minute=0, second=0, microsecond=0)
        return [d + timedelta(minutes=self.rng.randint(-60, 90)) for back in range(self.f["weeks"] * 7, 0, -1)
                if (d := today - timedelta(days=back)).weekday() in self.f["weekdays"] and self.rng.random() > 0.1]

    def weight_reps(self, name: str, role: str, reps_min: int, reps_max: int) -> tuple[float, int]:
        k = self.done.get(name, 0)
        span = reps_max - reps_min + 1
        kg = base_kg(name, role) * self.f["kg"]
        step = 2.5 if kg >= 20 else 1
        return (round_kg(kg + step * (k // span)) if kg else 0.0), reps_min + (k % span)

    def body(self) -> None:
        f, weeks = self.f, self.f["weeks"]
        trend = f.get("trend", 0.35)  # kg totales ganados/perdidos por semana
        for w in range(weeks + 1):
            day = (datetime.now(UTC) - timedelta(days=(weeks - w) * 7 + 1)).date()
            data = {"measured_on": day.isoformat(), "weight_kg": round(f["weight"] + trend * w / 2 + self.rng.uniform(-.3, .3), 1),
                    "body_fat_pct": round(f["bf"] + trend * w / 8 + self.rng.uniform(-.2, .2), 1)}
            if w % 2 == 0:
                s = 1 if f["sex"] == "male" else 0.9
                data.update(waist_cm=round(84 * s - trend * w / 3, 1), hip_cm=round(98 * (1 if f["sex"] == "male" else 1.04), 1), neck_cm=round(37 * s, 1),
                            chest_cm=round(100 * s + trend * w / 4, 1), arm_cm=round(34 * s + trend * w / 10, 1), thigh_cm=round(57 * s + trend * w / 8, 1))
            self.call("PUT", "/me/measurements", json=data)

    def health(self) -> None:
        for c in ("body", "recovery", "activity", "nutrition"):
            self.call("PUT", f"/me/health/consents/{c}")
        goal = self.f["goal"]
        kcal = {"hypertrophy": 2700, "strength": 3100, "fat_loss": 1800, "reconditioning": 2100, "maintenance": 2300}[goal]
        self.call("PUT", "/me/nutrition/target", json={"calories": kcal, "protein_g": round(self.f["weight"] * 1.9), "carbs_g": round(kcal * .42 / 4), "fat_g": round(kcal * .27 / 9)})
        today = datetime.now(UTC).date()
        samples = []
        for back in range(1, 22):
            d = (today - timedelta(days=back)).isoformat()
            tired = back in (3, 4, 11)
            row = {"sleep_hours": round(self.rng.uniform(5.4, 6.4) if tired else self.rng.uniform(6.8, 8.3), 1),
                   "resting_hr": round(self.rng.uniform(58, 62) if tired else self.rng.uniform(52, 60)),
                   "hrv_ms": round(self.rng.uniform(40, 46) if tired else self.rng.uniform(52, 70)),
                   "steps": round(self.rng.uniform(5500, 13000)), "active_kcal": round(self.rng.uniform(330, 740)),
                   "calories": round(kcal * self.rng.uniform(.88, 1.08)), "protein_g": round(self.f["weight"] * self.rng.uniform(1.5, 2.1)),
                   "carbs_g": round(kcal * .42 / 4 * self.rng.uniform(.85, 1.1)), "fat_g": round(kcal * .27 / 9 * self.rng.uniform(.85, 1.1)),
                   "fiber_g": round(self.rng.uniform(20, 36)), "water_ml": round(self.rng.uniform(1700, 3200))}
            samples += [{"kind": k, "day": d, "value": v, "source": "health_connect", "device": "Demo"} for k, v in row.items()]
        for i in range(0, len(samples), 500):
            self.call("POST", "/me/health/samples", json={"samples": samples[i:i + 500]})

    def custom_exercise(self) -> None:
        r = self.http.post("/me/exercises", json={"name": "Press Svend con disco", "primary_muscle": "chest", "equipment": ["dumbbell"],
                                                  "exercise_type": "isolation", "description": "Aprieta un disco entre las palmas y empuja al frente."})
        print(f"    ejercicio propio: {r.status_code}")


def trainer_builds_routine(base: str, f: dict) -> None:
    """El entrenador asignado completa el perfil deportivo del socio nuevo y le genera una rutina."""
    with _session_factory()() as db:
        mid = db.execute(text("select m.id from members m join users u on u.id=m.user_id where u.email=:e"), {"e": f"{f['user']}@{DOMAIN}"}).scalar_one()
        trainer_email = f"carlos@{DOMAIN}"  # entrenador general: cualquiera puede preparar la rutina de cualquier socio
        if db.scalar(text("select count(*) from workout_plans where member_id=:m"), {"m": mid}):
            return
    with httpx.Client(base_url=base, timeout=30) as http:
        tok = http.post("/auth/login", data={"username": trainer_email, "password": PASSWORD}).json()["access_token"]
        http.headers["Authorization"] = f"Bearer {tok}"
        r = http.put(f"/members/{mid}/sport-profile", json=dict(
            goal="hypertrophy", experience_level="beginner", days_per_week=3, session_minutes=60, equipment=f["equip"], limitations=[],
            height_cm=f["height"], weight_kg=f["weight"], health_data_consent=True, sports_history=f["history"]))
        r2 = http.post(f"/members/{mid}/workout-plans/generate", json={"name": "Iniciación · cuerpo completo"})
        print(f"    entrenador → perfil {r.status_code}, rutina {r2.status_code}")


def train_members(base: str) -> None:
    for f in FEATURED:
        if f.get("trainer_builds"):
            print(f"[B] {f['first']} {f['last']}: lo prepara su entrenador")
            trainer_builds_routine(base, f)
            continue
        if not f.get("goal"):
            print(f"[B] {f['first']} {f['last']}: sin entrenos (a propósito)")
            continue
        d = ShowcaseDemo(base, f)
        d.account()
        if d.has_history:
            print(f"[B] {f['first']} {f['last']}: ya tenía entrenos, se omite")
            continue
        sessions = d.profile_and_plan()
        dates = d.session_dates()
        for i, when in enumerate(dates):
            d.workout(sessions[i % len(sessions)], when)
        d.body()
        d.recovery()
        if f["health"]:
            d.health()
        if f.get("custom"):
            d.custom_exercise()
        print(f"[B] {f['first']} {f['last']}: {len(dates)} entrenos · {f['goal']}/{f['level']}")


def main() -> None:
    if get_settings().env == "production" and os.environ.get("TRANIA_DEMO_ALLOW_PROD") != "1":
        sys.exit("Operación prohibida en producción (solo añade datos; confirma con TRANIA_DEMO_ALLOW_PROD=1 y TRANIA_DEMO_PASSWORD)")
    sys.stdout.reconfigure(encoding="utf-8")  # consola de Windows (cp1252)
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="http://127.0.0.1:8000")
    ap.add_argument("--skip-training", action="store_true", help="solo crea el gimnasio (no necesita la API)")
    a = ap.parse_args()
    rng = random.Random(2026)
    with _session_factory()() as db:
        exists = db.scalar(select(func.count(Gym.id)).where(Gym.slug == SLUG))
        if exists:
            print("[A] El gimnasio ya existe: no se vuelve a crear")
        else:
            build_gym(db, rng)
    if a.skip_training:
        return
    try:
        httpx.get(f"{a.base_url}/health", timeout=5).raise_for_status()
    except Exception as exc:  # noqa: BLE001
        sys.exit(f"La API no responde en {a.base_url} ({exc}). Arráncala y repite (o usa --skip-training).")
    bank_statement(a.base_url)
    train_members(a.base_url)
    print("\n=== LISTO ===")
    print(f"Admin:       {ADMIN_EMAIL} / {PASSWORD}")
    print(f"Entrenador:  carlos@{DOMAIN} / {PASSWORD}  (también laura, alex, nerea)")
    for f in FEATURED:
        print(f"Socio:       {f['user']}@{DOMAIN} / {PASSWORD}  — {f['first']} {f['last']}: {f['note']}")


if __name__ == "__main__":
    main()
