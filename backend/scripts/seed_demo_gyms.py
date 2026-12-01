"""Rellena de datos de DEMOSTRACIÓN el panel del superadmin y el de cada administrador de gimnasio.

    python scripts/seed_demo_gyms.py

- Crea (si no existen) los gimnasios «Iron Temple» (elite, Barcelona) y «FitZone Valencia» (pro) con su administrador.
- Rellena también «TranIA Gym» (el de desarrollo), que está casi vacío.
- Por gimnasio: tarifas, ~30 socios con 6-8 meses de altas/renovaciones, pagos (efectivo, tarjeta, transferencia, algún
  pendiente y reembolso) con facturas, salas y equipos (alguno averiado), clases con reservas y asistencia, accesos al
  torno y actividad reciente. Para el superadmin: plan SaaS, historial de cambios de plan y facturas a cada gimnasio.
- Idempotente: un gimnasio que ya tiene pagos no se vuelve a rellenar. Datos ficticios, solo para desarrollo local.
"""
import random
import sys
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import func, select

from app.core import audit
from app.core.config import get_settings
from app.core.db import _session_factory
from app.core.permissions import Role
from app.core.security import hash_password
from app.models import (
    AccessLog, Attendance, Booking, Employee, Equipment, EquipmentEvent, Gym, GymClass, GymPlanHistory, GymSaaSInvoice,
    Invoice, Member, Membership, MembershipPlan, Payment, Room, Schedule, User,
)
from app.models import Role as RoleModel
from app.modules.members.router import new_access_code

PASSWORD = "adminadmin123"  # solo desarrollo local
NOW = datetime.now(UTC)
TODAY = NOW.date()
FIRST = "Lucía Marcos Elena Pablo Sara Diego Irene Hugo Carla Álvaro Noa Mateo Paula Daniel Alba Iván Marta Rubén Julia Adrián Ainhoa Sergio Nuria Óscar Laia Jorge Claudia Víctor Eva Raúl".split()
LAST = "García López Martín Sánchez Pérez Gómez Ruiz Díaz Moreno Muñoz Álvarez Romero Navarro Torres Domínguez Gil Vázquez Serrano Ramos Blanco Molina".split()
PLAN_SPECS = [("Mensual", 3500, 30, "access"), ("Trimestral", 9000, 90, "access"), ("Anual", 32000, 365, "access"), ("Clases dirigidas", 2000, 30, "classes")]
CLASSES = [("Spinning", 20, 45), ("Yoga", 15, 60), ("Pilates", 12, 55), ("Boxeo", 14, 50), ("HIIT", 18, 40), ("Zumba", 25, 50)]
ROOMS = [("Sala de musculación", 60), ("Sala de spinning", 24), ("Sala funcional", 20), ("Sala de yoga", 16)]
EQUIPMENT = [("Prensa de piernas", "machine"), ("Press de pecho", "machine"), ("Jalón al pecho", "pulley"), ("Polea cruzada", "pulley"),
             ("Banco plano 1", "bench"), ("Banco inclinado", "bench"), ("Rack de sentadillas", "other"), ("Barra olímpica 20 kg", "barbell"),
             ("Mancuernas 2-30 kg", "dumbbell"), ("Máquina de abductores", "machine"), ("Remo sentado", "machine"), ("Kettlebells", "accessory")]
SPECS = [  # nombre, slug, ciudad, plan SaaS, precio SaaS (cts/mes), dominio, entrenadores
    ("Iron Temple", "iron-temple", "Barcelona", "elite", 14900, "irontemple.com", ["Marc Vila", "Núria Casals", "Pol Serra"]),
    ("FitZone Valencia", "fitzone-valencia", "Valencia", "pro", 7900, "fitzone.com", ["Andrea Folch", "Joan Ferrer"]),
]


def pick_name(rng: random.Random, used: set[str]) -> tuple[str, str]:
    while True:
        n = (rng.choice(FIRST), f"{rng.choice(LAST)} {rng.choice(LAST)}")
        if n not in used:
            used.add(n)
            return n


def ascii_(s: str) -> str:
    return s.lower().translate(str.maketrans("áéíóúüñ ", "aeiouun."))


def months_ago(n: int) -> date:
    return TODAY - timedelta(days=30 * n)


def fill_gym(db, gym: Gym, role_ids: dict, rng: random.Random, domain: str, n_members: int, admin: User | None) -> dict:
    """Llena un gimnasio ya creado (con admin y, si procede, entrenadores). No hace commit."""
    used: set[str] = set()
    trainers = list(db.scalars(select(Employee).where(Employee.gym_id == gym.id, Employee.is_trainer.is_(True))))

    plans = {}
    for name, price, days, cat in PLAN_SPECS:
        p = db.scalar(select(MembershipPlan).where(MembershipPlan.gym_id == gym.id, MembershipPlan.name == name))
        if p is None:
            p = MembershipPlan(gym_id=gym.id, name=name, price_cents=price, duration_days=days, category=cat,
                               description=f"Tarifa {name.lower()}")
            db.add(p)
        plans[name] = p
    rooms = []
    for name, cap in ROOMS:
        r = db.scalar(select(Room).where(Room.gym_id == gym.id, func.lower(Room.name) == name.lower())) or Room(gym_id=gym.id, name=name, capacity=cap)
        db.add(r)
        rooms.append(r)
    eqs = []
    for name, cat in EQUIPMENT:
        e = db.scalar(select(Equipment).where(Equipment.gym_id == gym.id, func.lower(Equipment.name) == name.lower())) or Equipment(
            gym_id=gym.id, name=name, category=cat)
        db.add(e)
        eqs.append(e)
    db.flush()
    for e in eqs:
        e.room_id = rooms[0].id
    for e, (kind, desc) in zip(rng.sample(eqs, 3), [("breakdown", "Cable roto, pendiente de repuesto"), ("maintenance", "Revisión trimestral"), ("breakdown", "Asiento suelto")]):
        e.status = "out_of_order" if kind == "breakdown" else "maintenance"
        db.add(EquipmentEvent(gym_id=gym.id, equipment_id=e.id, kind=kind, description=desc, created_by=admin.id if admin else None,
                              created_at=NOW - timedelta(days=rng.randint(1, 9))))

    # ---- socios, membresías en cadena, pagos y facturas
    members: list[Member] = []
    pay_count = inv_count = 0
    for i in range(n_members):
        first, last = pick_name(rng, used)
        joined = TODAY - timedelta(days=rng.randint(10, 240))
        churned = rng.random() < 0.16
        m = Member(gym_id=gym.id, first_name=first, last_name=last, email=f"{ascii_(first)}.{ascii_(last.split()[0])}{i}@mail.com",
                   phone=f"6{rng.randint(10000000, 99999999)}", sex=rng.choice(["male", "female"]),
                   birth_date=date(rng.randint(1970, 2003), rng.randint(1, 12), rng.randint(1, 28)), status="inactive" if churned else "active",
                   joined_at=joined, left_at=(joined + timedelta(days=rng.randint(60, 150))) if churned else None,
                   access_code=new_access_code(), trainer_id=rng.choice(trainers).id if trainers and rng.random() < .5 else None)
        db.add(m)
        db.flush()
        members.append(m)
        plan = plans[rng.choices(["Mensual", "Trimestral", "Anual", "Clases dirigidas"], [6, 2, 1, 1])[0]]
        start, prev = joined, None
        stop = m.left_at or TODAY + timedelta(days=45)
        while start <= min(TODAY, stop):
            end = start + timedelta(days=plan.duration_days - 1)
            ms = Membership(gym_id=gym.id, member_id=m.id, plan_id=plan.id, category=plan.category, start_date=start, end_date=end,
                            price_cents=plan.price_cents, currency=gym.currency, renewed_from_id=prev.id if prev else None,
                            created_at=datetime.combine(start, datetime.min.time(), UTC))
            db.add(ms)
            db.flush()
            status = "paid" if rng.random() > 0.05 else "pending"
            pay = Payment(gym_id=gym.id, member_id=m.id, membership_id=ms.id, amount_cents=plan.price_cents, currency=gym.currency,
                          method=rng.choices(["card", "cash", "transfer"], [6, 2, 2])[0], status=status, concept=f"Cuota {plan.name}",
                          paid_at=datetime.combine(start, datetime.min.time(), UTC) + timedelta(hours=10) if status == "paid" else None,
                          created_at=datetime.combine(start, datetime.min.time(), UTC))
            if status == "paid" and rng.random() < 0.04:
                pay.refunded_cents = pay.amount_cents // 2
            db.add(pay)
            db.flush()
            pay_count += 1
            if status == "paid" and pay.method != "cash":
                inv_count += 1
                db.add(Invoice(gym_id=gym.id, payment_id=pay.id, number=f"{start.year}-{inv_count:06d}", issued_at=pay.paid_at,
                               total_cents=pay.amount_cents, tax_rate_bp=2100, customer_name=f"{m.first_name} {m.last_name}"))
            prev, start = ms, end + timedelta(days=1)
    db.flush()

    # ---- clases, horarios (pasados y próximos), reservas y asistencia
    gclasses = []
    for name, cap, mins in CLASSES:
        c = db.scalar(select(GymClass).where(GymClass.gym_id == gym.id, GymClass.name == name)) or GymClass(
            gym_id=gym.id, name=name, default_capacity=cap, duration_minutes=mins, default_trainer_id=rng.choice(trainers).id if trainers else None)
        db.add(c)
        gclasses.append(c)
    db.flush()
    active_members = [m for m in members if m.status == "active"]
    sched_n = book_n = att_n = 0
    for back in range(-14, 29):  # 4 semanas atrás y 2 por delante
        day = TODAY - timedelta(days=back)
        if day.weekday() == 6:
            continue
        for hour in rng.sample([8, 10, 12, 18, 19, 20], 3):
            c = rng.choice(gclasses)
            starts = datetime.combine(day, datetime.min.time(), UTC).replace(hour=hour)
            sch = Schedule(gym_id=gym.id, class_id=c.id, room_id=rng.choice(rooms[1:]).id, trainer_id=c.default_trainer_id,
                           starts_at=starts, ends_at=starts + timedelta(minutes=c.duration_minutes), capacity=c.default_capacity or 15,
                           status="cancelled" if rng.random() < 0.04 else "scheduled")
            db.add(sch)
            db.flush()
            sched_n += 1
            if sch.status == "cancelled":
                continue
            for m in rng.sample(active_members, min(len(active_members), rng.randint(4, min(14, sch.capacity)))):
                b = Booking(gym_id=gym.id, schedule_id=sch.id, member_id=m.id, status="booked")
                if rng.random() < 0.07:
                    b.status, b.cancelled_at = "cancelled", starts - timedelta(hours=rng.randint(3, 30))
                db.add(b)
                book_n += 1
                if b.status == "booked" and starts < NOW and rng.random() < 0.8:
                    db.add(Attendance(gym_id=gym.id, schedule_id=sch.id, member_id=m.id, checked_in_at=starts + timedelta(minutes=rng.randint(-8, 6)),
                                      recorded_by=admin.id if admin else None))
                    att_n += 1
    # ---- accesos al torno (30 días)
    acc_n = 0
    for m in active_members:
        for back in range(1, 31):
            if rng.random() < 0.42:  # ~3 visitas por semana
                t = datetime.combine(TODAY - timedelta(days=back), datetime.min.time(), UTC) + timedelta(hours=rng.choice([7, 8, 9, 12, 17, 18, 19, 20]), minutes=rng.randint(0, 59))
                db.add(AccessLog(gym_id=gym.id, member_id=m.id, direction="in", result="granted", method="qr", created_at=t))
                acc_n += 1
    denied_pool = [x for x in members if x.status == "inactive"] or members
    for m in rng.sample(denied_pool, min(4, len(denied_pool))):
        db.add(AccessLog(gym_id=gym.id, member_id=m.id, direction="in", result="denied", reason="membership_expired", method="qr",
                         created_at=NOW - timedelta(days=rng.randint(0, 6), hours=rng.randint(0, 8))))
    # ---- actividad reciente (la lista del panel sale de la auditoría)
    for _ in range(14):
        m = rng.choice(members)
        audit.record(db, action=rng.choice(["member.create", "payment.create", "membership.create", "booking.create", "attendance.record"]),
                     entity_type="member", entity_id=m.id, actor_user_id=admin.id if admin else None, gym_id=gym.id)
    db.flush()
    return {"members": len(members), "payments": pay_count, "invoices": inv_count, "schedules": sched_n, "bookings": book_n, "attendance": att_n, "access": acc_n}


def saas_billing(db, gym: Gym, rng: random.Random, history: list[tuple[str, str, str]]) -> int:
    """Plan SaaS del gimnasio, su historial de cambios y las facturas mensuales a TranIA."""
    if gym.plan_tier == "free":
        return 0
    gym.plan_status, gym.plan_started_at = "active", NOW - timedelta(days=30 * len(history) + 30)
    gym.plan_expires_at = NOW + timedelta(days=rng.randint(5, 28))
    for frm, to, reason in history:
        db.add(GymPlanHistory(gym_id=gym.id, from_tier=frm, to_tier=to, reason=reason))
    n = 6
    for k in range(n):
        start = NOW - timedelta(days=30 * (n - k))
        db.add(GymSaaSInvoice(gym_id=gym.id, number=f"SAAS-{gym.slug[:4].upper()}-{k + 1:04d}", plan_tier=gym.plan_tier,
                              amount_cents=gym.plan_price_cents, status="paid", payment_method="card", reference=f"demo_{gym.slug}_{k}",
                              period_start=start, period_end=start + timedelta(days=30), paid_at=start))
    return n


def main() -> None:
    if get_settings().env == "production":
        sys.exit("Operación prohibida en producción")
    rng = random.Random(7)
    with _session_factory()() as db:
        role_ids = {r.name: r.id for r in db.scalars(select(RoleModel))}
        report = {}
        # 1) gimnasios nuevos con admin y entrenadores
        for name, slug, city, tier, price, domain, trainer_names in SPECS:
            gym = db.scalar(select(Gym).where(Gym.slug == slug))
            if gym is None:
                gym = Gym(name=name, slug=slug, city=city, country="ES", email=f"info@{domain}", plan_tier=tier, plan_price_cents=price,
                          legal_name=f"{name} S.L.", tax_id=f"B{rng.randint(10000000, 99999999)}", online_payments_enabled=True)
                db.add(gym)
                db.flush()
                admin = User(gym_id=gym.id, role_id=role_ids[Role.ADMIN.value], email=f"admin@{domain}", password_hash=hash_password(PASSWORD),
                             first_name="Admin", last_name=name)
                db.add(admin)
                db.flush()
                for t in trainer_names:
                    f, l = t.split(" ", 1)
                    u = User(gym_id=gym.id, role_id=role_ids[Role.TRAINER.value], email=f"{ascii_(f)}@{domain}", password_hash=hash_password(PASSWORD),
                             first_name=f, last_name=l)
                    db.add(u)
                    db.flush()
                    db.add(Employee(gym_id=gym.id, user_id=u.id, first_name=f, last_name=l, email=u.email, is_trainer=True, job_title="Entrenador/a"))
                db.flush()
                saas_billing(db, gym, rng, [("free", "pro", "upgrade")] + ([("pro", tier, "upgrade")] if tier == "elite" else []))
        # 2) ahora se llenan los tres (el de desarrollo incluido)
        for gym in db.scalars(select(Gym).where(Gym.kind == "gym").order_by(Gym.created_at)):
            if db.scalar(select(func.count(Payment.id)).where(Payment.gym_id == gym.id)):
                report[gym.name] = "ya tenía datos: no se toca"
                continue
            admin = db.scalar(select(User).join(RoleModel, RoleModel.id == User.role_id).where(User.gym_id == gym.id, RoleModel.name == Role.ADMIN.value))
            domain = (admin.email.split("@")[1] if admin else f"{gym.slug}.com")
            if gym.slug == "trania-gym":  # el de desarrollo pasa a PRO para que se vean inteligencia y bienestar
                gym.plan_tier, gym.plan_price_cents, gym.online_payments_enabled = "pro", 7900, True
                saas_billing(db, gym, rng, [("free", "pro", "upgrade")])
            report[gym.name] = fill_gym(db, gym, role_ids, rng, domain, n_members=28 if gym.slug != "iron-temple" else 36, admin=admin)
        db.commit()
    for k, v in report.items():
        print(f"{k}: {v}")


if __name__ == "__main__":
    main()
