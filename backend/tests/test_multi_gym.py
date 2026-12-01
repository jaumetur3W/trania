"""Una cuenta puede ser socia de varios gimnasios a la vez («entre semana en Valencia y el finde en el pueblo»),
y los entrenadores son generales: ven a todos los socios de su gimnasio."""
from datetime import date, timedelta

from sqlalchemy import func, select

from app.core.permissions import Role
from app.models import Employee, Member, Membership
from app.modules.members.router import new_access_code

PLAN = {"name": "Mensual", "price_cents": 3000, "duration_days": 30}


def _setup(make_gym, make_user, auth, client, db):
    """Gimnasio A (Valencia) donde ya es socio con cuota vigente y gimnasio B (pueblo) con una tarifa para unirse."""
    a = make_gym("valencia", "Valencia Fit", plan_tier="pro", city="Valencia")
    b = make_gym("pueblo", "Gym del Pueblo", plan_tier="pro", city="Chera")
    make_user("admin-a@example.com", Role.ADMIN, a)
    make_user("admin-b@example.com", Role.ADMIN, b)
    ha, hb = auth("admin-a@example.com"), auth("admin-b@example.com")
    plan_a = client.post("/plans", json=PLAN, headers=ha).json()
    plan_b = client.post("/plans", json={**PLAN, "price_cents": 2000}, headers=hb).json()
    user = make_user("socio@example.com", Role.MEMBER, a, first_name="Marc", last_name="Soler")
    m = Member(gym_id=a.id, user_id=user.id, first_name="Marc", last_name="Soler", email=user.email, access_code=new_access_code())
    db.add(m)
    db.flush()
    today = date.today()
    db.add(Membership(gym_id=a.id, member_id=m.id, plan_id=plan_a["id"], category="access", start_date=today,
                      end_date=today + timedelta(days=29), price_cents=3000, currency="EUR"))
    db.commit()
    return a, b, plan_a, plan_b, ha, hb, auth("socio@example.com"), m


def _join_b(client, b, plan_b, h):
    co = client.post("/onboarding/join", json={"gym_id": str(b.id), "plan_id": plan_b["id"]}, headers=h)
    assert co.status_code == 201, co.text
    assert client.post(f"/me/checkout/{co.json()['id']}/simulate", headers=h).json()["status"] == "completed"


def test_un_socio_de_un_gimnasio_puede_unirse_a_otro_y_cambiar_entre_ellos(client, auth, make_gym, make_user, db):
    a, b, plan_a, plan_b, ha, hb, h, m_a = _setup(make_gym, make_user, auth, client, db)
    assert {g["name"]: g["already_member"] for g in client.get("/onboarding/gyms", headers=h).json()} == {"Valencia Fit": True, "Gym del Pueblo": False}
    assert [g["name"] for g in client.get("/me/gyms", headers=h).json()] == ["Valencia Fit"]

    _join_b(client, b, plan_b, h)
    me = client.get("/auth/me", headers=h).json()
    assert me["gym_id"] == str(b.id) and me["gym_name"] == "Gym del Pueblo"        # pasa a trabajar en el recién contratado

    gyms = {g["name"]: g for g in client.get("/me/gyms", headers=h).json()}
    assert set(gyms) == {"Valencia Fit", "Gym del Pueblo"}
    assert gyms["Gym del Pueblo"]["is_current"] and not gyms["Valencia Fit"]["is_current"]
    assert gyms["Valencia Fit"]["price_cents"] == 3000 and gyms["Gym del Pueblo"]["price_cents"] == 2000   # dos mensualidades a la vez
    assert all(g["valid_until"] for g in gyms.values())

    # dos fichas de socio y dos membresías vigentes, una en cada gimnasio
    db.expire_all()
    assert db.scalar(select(func.count(Member.id)).where(Member.user_id == m_a.user_id, Member.status == "active")) == 2
    assert db.scalar(select(func.count(Membership.id)).join(Member, Member.id == Membership.member_id).where(Member.user_id == m_a.user_id)) == 2
    qr_b = client.get("/me/qr", headers=h).json()["access_code"]

    # cambia a Valencia: su QR y lo que ve cada gimnasio son los de ese gimnasio
    sw = client.post(f"/me/gyms/{a.id}/switch", headers=h)
    assert sw.status_code == 200 and sw.json()["gym_id"] == str(a.id) and sw.json()["member_id"] == str(m_a.id)
    assert client.get("/me/qr", headers=h).json()["access_code"] != qr_b
    assert "socio@example.com" in {x["email"] for x in client.get("/members", headers=ha).json()}
    assert "socio@example.com" in {x["email"] for x in client.get("/members", headers=hb).json()}
    assert client.post(f"/me/gyms/{b.id}/switch", headers=h).json()["gym_name"] == "Gym del Pueblo"


def test_no_se_puede_activar_un_gimnasio_ajeno_ni_unirse_dos_veces(client, auth, make_gym, make_user, db):
    a, b, plan_a, plan_b, ha, hb, h, _ = _setup(make_gym, make_user, auth, client, db)
    ajeno = make_gym("otro", "Otro Gym", plan_tier="pro")
    assert client.post(f"/me/gyms/{b.id}/switch", headers=h).status_code == 404        # aún no es socio de B
    assert client.post(f"/me/gyms/{ajeno.id}/switch", headers=h).status_code == 404
    assert client.get("/auth/me", headers=h).json()["gym_id"] == str(a.id)
    _join_b(client, b, plan_b, h)
    # ya es socio activo del pueblo: no puede volver a «unirse» (renovaría desde Suscripciones)
    assert client.post("/onboarding/join", json={"gym_id": str(b.id), "plan_id": plan_b["id"]}, headers=h).status_code == 409
    # un admin no tiene varios gimnasios
    assert client.get("/me/gyms", headers=ha).status_code == 403
    assert client.post(f"/me/gyms/{a.id}/switch", headers=hb).status_code == 403


def test_si_el_pago_del_segundo_gimnasio_falla_sigue_en_el_primero(client, auth, make_gym, make_user, db):
    a, b, _, plan_b, _, _, h, _ = _setup(make_gym, make_user, auth, client, db)
    co = client.post("/onboarding/join", json={"gym_id": str(b.id), "plan_id": plan_b["id"]}, headers=h).json()
    client.post(f"/me/checkout/{co['id']}/simulate?approve=false", headers=h)
    assert client.get("/auth/me", headers=h).json()["gym_id"] == str(a.id)
    assert [g["name"] for g in client.get("/me/gyms", headers=h).json()] == ["Valencia Fit"]   # la ficha pendiente no cuenta


def test_los_entrenadores_son_generales_y_ven_a_todos_los_socios_de_su_gimnasio(client, auth, make_gym, make_user, db):
    a = make_gym("gym-a", "A", plan_tier="pro")
    b = make_gym("gym-b", "B", plan_tier="pro")
    make_user("admin@example.com", Role.ADMIN, a)
    tu = make_user("trainer@example.com", Role.TRAINER, a)
    db.add(Employee(gym_id=a.id, user_id=tu.id, first_name="Eva", last_name="Coach", is_trainer=True))
    db.commit()
    ha, ht = auth("admin@example.com"), auth("trainer@example.com")
    client.post("/members", json={"first_name": "Uno", "last_name": "A"}, headers=ha)
    other = client.post("/members", json={"first_name": "Dos", "last_name": "A"}, headers=ha).json()      # sin entrenador asignado
    foreign = Member(gym_id=b.id, first_name="Ajeno", last_name="B", access_code=new_access_code())
    db.add(foreign)
    db.commit()
    names = {m["first_name"] for m in client.get("/members", headers=ht).json()}
    assert names == {"Uno", "Dos"}                                               # todos los de su gimnasio, ninguno de otro
    assert client.get(f"/members/{other['id']}", headers=ht).status_code == 200
    assert client.get(f"/members/{foreign.id}", headers=ht).status_code == 404   # el aislamiento entre gimnasios se mantiene
