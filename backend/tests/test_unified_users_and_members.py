"""Batería de pruebas automatizadas para el Sistema Unificado de Usuarios, Socios y Equipo.

Cubre las 14 especificaciones y requisitos obligatorios:
1. Crear socio crea usuario automáticamente.
2. El usuario aparece en /users con sus datos y badges.
3. El socio aparece en /members vinculado a su user_id.
4. Vincular usuario existente no duplica la identidad.
5. Crear entrenador crea usuario con rol TRAINER.
6. El entrenador aparece en /users y /employees.
7. Incorporar usuario existente a equipo conserva la identidad y ajusta el rol.
8. Una persona puede tener relaciones legítimas en varios gimnasios (Socio de A, Entrenador de B).
9. Roles y permisos se aplican correctamente según el rol del usuario.
10. Se bloquea la duplicación de vinculaciones incompatibles en el mismo gimnasio (409 Conflict).
11. La baja lógica de socio/empleado conserva la cuenta de usuario y su historial.
12. El socio dado de baja pierde el acceso a las funciones de socio en ese gimnasio.
13. Flujo completo de invitación y activación de cuentas (token, validación, aceptación y login).
14. Aislamiento multi-tenant estricto entre gimnasios.
"""

import uuid
from sqlalchemy import select

from app.core.permissions import Role
from app.models import Employee, Member, Role as RoleModel, User


def test_1_create_member_creates_user(client, world, db):
    """1. Al crear un socio nuevo se genera obligatoriamente su cuenta de usuario con rol MEMBER."""
    payload = {
        "first_name": "Carlos",
        "last_name": "SocioNuevo",
        "email": "carlos.nuevo@example.com",
        "phone": "600111222",
        "create_user": True,
        "password": "Password-Segura-123",
    }
    r = client.post("/members", json=payload, headers=world.h["admin"])
    assert r.status_code == 201, r.text
    m_data = r.json()
    assert m_data["user_id"] is not None

    user = db.get(User, uuid.UUID(m_data["user_id"]))
    assert user is not None
    assert user.email == "carlos.nuevo@example.com"
    assert user.role.name == Role.MEMBER.value
    assert user.gym_id == world.a.id
    assert user.is_active is True


def test_2_user_appears_in_users_list(client, world):
    """2. El usuario recién creado aparece en /users con rol MEMBER y badge de socio."""
    payload = {
        "first_name": "Beatriz",
        "last_name": "ListaUsers",
        "email": "beatriz.users@example.com",
        "create_user": True,
        "password": "Password-Segura-123",
    }
    r_create = client.post("/members", json=payload, headers=world.h["admin"])
    assert r_create.status_code == 201

    r_users = client.get("/users?q=beatriz.users", headers=world.h["admin"])
    assert r_users.status_code == 200
    users = r_users.json()
    assert len(users) == 1
    u = users[0]
    assert u["email"] == "beatriz.users@example.com"
    assert u["role"] == "MEMBER"
    assert u["is_member"] is True
    assert u["member_id"] == r_create.json()["id"]


def test_3_member_appears_in_members_list(client, world):
    """3. El socio aparece en /members vinculado a su user_id."""
    payload = {
        "first_name": "Daniel",
        "last_name": "EnMembers",
        "email": "daniel.members@example.com",
        "create_user": True,
        "password": "Password-Segura-123",
    }
    r_create = client.post("/members", json=payload, headers=world.h["admin"])
    assert r_create.status_code == 201
    member_id = r_create.json()["id"]
    user_id = r_create.json()["user_id"]

    r_list = client.get(f"/members?q=Daniel", headers=world.h["admin"])
    assert r_list.status_code == 200
    members = [m for m in r_list.json() if m["id"] == member_id]
    assert len(members) == 1
    assert members[0]["user_id"] == user_id


def test_4_link_existing_user_does_not_duplicate(client, world, make_user, db):
    """4. Vincular un usuario existente crea la ficha de socio sin duplicar la cuenta de usuario."""
    # Usuario registrado previamente (por ejemplo sin gimnasio o registrado en la plataforma)
    user = make_user("existente.socio@example.com", Role.MEMBER, gym=None)
    user_id = str(user.id)

    # Ver número inicial de usuarios con ese email
    count_before = len(db.scalars(select(User).where(User.email == "existente.socio@example.com")).all())
    assert count_before == 1

    payload = {
        "first_name": "Existente",
        "last_name": "Socio",
        "user_id": user_id,
        "notes": "Vinculado desde cuenta previa",
    }
    r = client.post("/members", json=payload, headers=world.h["admin"])
    assert r.status_code == 201, r.text
    m_data = r.json()
    assert m_data["user_id"] == user_id

    # Comprobar que no se duplicó el usuario
    db.expire_all()
    users_after = db.scalars(select(User).where(User.email == "existente.socio@example.com")).all()
    assert len(users_after) == 1
    # Y que ahora quedó asociado al gimnasio A
    assert users_after[0].gym_id == world.a.id


def test_5_create_trainer_creates_user(client, world, db):
    """5. Crear un entrenador en equipo genera obligatoriamente su usuario con rol TRAINER."""
    payload = {
        "first_name": "Elena",
        "last_name": "Entrenadora",
        "email": "elena.trainer@example.com",
        "job_title": "Entrenadora Personal",
        "is_trainer": True,
        "specialties": ["Fuerza", "Hipertrofia"],
        "password": "Password-Segura-123",
    }
    r = client.post("/employees", json=payload, headers=world.h["admin"])
    assert r.status_code == 201, r.text
    emp_data = r.json()
    assert emp_data["user_id"] is not None

    user = db.get(User, uuid.UUID(emp_data["user_id"]))
    assert user is not None
    assert user.email == "elena.trainer@example.com"
    assert user.role.name == Role.TRAINER.value
    assert user.gym_id == world.a.id


def test_6_trainer_appears_in_users_and_employees(client, world):
    """6. El entrenador aparece tanto en /users como en /employees con su badge de equipo."""
    payload = {
        "first_name": "Fernando",
        "last_name": "Coach",
        "email": "fernando.coach@example.com",
        "job_title": "Coach de Fuerza",
        "is_trainer": True,
        "password": "Password-Segura-123",
    }
    r_emp = client.post("/employees", json=payload, headers=world.h["admin"])
    assert r_emp.status_code == 201
    emp_id = r_emp.json()["id"]

    # En /employees
    r_list_emp = client.get("/employees", headers=world.h["admin"])
    assert r_list_emp.status_code == 200
    assert any(e["id"] == emp_id for e in r_list_emp.json())

    # En /users
    r_list_users = client.get("/users?q=fernando.coach", headers=world.h["admin"])
    assert r_list_users.status_code == 200
    users = r_list_users.json()
    assert len(users) == 1
    assert users[0]["is_employee"] is True
    assert users[0]["employee_id"] == emp_id
    assert users[0]["employee_job_title"] == "Coach de Fuerza"
    assert users[0]["role"] == "TRAINER"


def test_7_incorporate_existing_user_to_team(client, world, make_user, db):
    """7. Incorporar usuario existente al equipo conserva la identidad y eleva su rol a TRAINER."""
    # Un usuario que era MEMBER
    member_user = make_user("promocion.socio@example.com", Role.MEMBER, gym=None)

    payload = {
        "first_name": "Promocionado",
        "last_name": "Trainer",
        "user_id": str(member_user.id),
        "job_title": "Entrenador Promocionado",
        "is_trainer": True,
    }
    r = client.post("/employees", json=payload, headers=world.h["admin"])
    assert r.status_code == 201, r.text

    # No se duplicó
    users = db.scalars(select(User).where(User.email == "promocion.socio@example.com")).all()
    assert len(users) == 1
    # Rol elevado a TRAINER
    assert users[0].role.name == Role.TRAINER.value


def test_8_single_identity_multiple_gyms(client, world, make_user, db):
    """8. Una persona puede tener relaciones legítimas en varios gimnasios (Socio de A, Entrenador de B)."""
    persona = make_user("persona.multigym@example.com", Role.MEMBER, gym=world.a)
    uid = str(persona.id)

    # 1. Socio en Gimnasio A
    r_mem_a = client.post("/members", json={"first_name": "P", "last_name": "M", "user_id": uid}, headers=world.h["admin"])
    assert r_mem_a.status_code == 201

    # 2. Empleado/Entrenador en Gimnasio B
    r_emp_b = client.post(
        "/employees",
        json={"first_name": "P", "last_name": "M", "user_id": uid, "job_title": "Trainer en B", "is_trainer": True},
        headers=world.h["admin_b"],
    )
    assert r_emp_b.status_code == 201, r_emp_b.text

    # Comprobar que en la base de datos existen ambos registros vinculados al mismo user_id
    mem_a = db.scalar(select(Member).where(Member.gym_id == world.a.id, Member.user_id == persona.id))
    emp_b = db.scalar(select(Employee).where(Employee.gym_id == world.b.id, Employee.user_id == persona.id))
    assert mem_a is not None
    assert emp_b is not None


def test_9_roles_and_permissions_applied(client, world):
    """9. Roles y permisos se aplican correctamente según el rol del usuario."""
    # Un TRAINER no tiene permiso para crear gimnasios ni planes
    r_gym = client.post("/gyms", json={"name": "Gym Ilegal", "slug": "gym-ilegal"}, headers=world.h["trainer"])
    assert r_gym.status_code == 403

    # Pero un ADMIN sí puede gestionar miembros
    r_mem = client.get("/members", headers=world.h["admin"])
    assert r_mem.status_code == 200


def test_10_duplicate_link_in_same_gym_blocked(client, world, make_user):
    """10. Intentar vincular dos veces al mismo usuario como socio en el mismo gimnasio devuelve 409 Conflict."""
    u = make_user("duplicado.test@example.com", Role.MEMBER, gym=world.a)
    uid = str(u.id)

    # Primera vinculación
    r1 = client.post("/members", json={"first_name": "Dup", "last_name": "Uno", "user_id": uid}, headers=world.h["admin"])
    assert r1.status_code == 201

    # Segunda vinculación del mismo usuario en el mismo gimnasio -> 409 Conflict
    r2 = client.post("/members", json={"first_name": "Dup", "last_name": "Dos", "user_id": uid}, headers=world.h["admin"])
    assert r2.status_code == 409
    assert "ya es socio" in r2.json()["detail"].lower() or "vinculado" in r2.json()["detail"].lower()

    # Lo mismo para empleados: vincular el mismo user dos veces en el mismo gimnasio -> 409
    r_emp1 = client.post("/employees", json={"first_name": "Dup", "last_name": "Emp", "user_id": uid, "job_title": "T1"}, headers=world.h["admin"])
    assert r_emp1.status_code == 201

    r_emp2 = client.post("/employees", json={"first_name": "Dup", "last_name": "Emp", "user_id": uid, "job_title": "T2"}, headers=world.h["admin"])
    assert r_emp2.status_code == 409


def test_11_delete_member_preserves_user_identity(client, world, db):
    """11. Dar de baja lógica a un socio desactiva la ficha pero conserva intacta la cuenta User."""
    payload = {
        "first_name": "Conservar",
        "last_name": "Usuario",
        "email": "conservar.user@example.com",
        "create_user": True,
        "password": "Password-Segura-123",
    }
    r = client.post("/members", json=payload, headers=world.h["admin"])
    assert r.status_code == 201
    member_id = r.json()["id"]
    user_id = uuid.UUID(r.json()["user_id"])

    # Dar de baja al socio
    r_del = client.delete(f"/members/{member_id}", headers=world.h["admin"])
    assert r_del.status_code == 204

    # La ficha de socio pasa a status=inactive y deleted_at IS NOT NULL
    member = db.get(Member, uuid.UUID(member_id))
    assert member.status == "inactive"
    assert member.deleted_at is not None

    # La cuenta de usuario sigue existiendo y activa
    user = db.get(User, user_id)
    assert user is not None
    assert user.deleted_at is None
    assert user.is_active is True


def test_12_deactivated_member_loses_gym_access(client, world, auth):
    """12. El usuario dado de baja como socio pierde el acceso a /me/member."""
    email = "acceso.test@example.com"
    pwd = "Password-Segura-123"
    r = client.post(
        "/members",
        json={"first_name": "Acceso", "last_name": "Test", "email": email, "create_user": True, "password": pwd},
        headers=world.h["admin"],
    )
    assert r.status_code == 201
    member_id = r.json()["id"]

    # Iniciar sesión como el socio
    socio_auth = auth(email, pwd)
    r_me = client.get("/me/member", headers=socio_auth)
    assert r_me.status_code == 200

    # Dar de baja
    client.delete(f"/members/{member_id}", headers=world.h["admin"])

    # Ahora /me/member da 404
    r_me_after = client.get("/me/member", headers=socio_auth)
    assert r_me_after.status_code == 404


def test_13_invitation_and_activation_flow(client, world, db):
    """13. Flujo completo de invitación, validación de token, establecimiento de contraseña y activación."""
    payload = {
        "first_name": "Invitado",
        "last_name": "Socio",
        "email": "invitado.flow@example.com",
        "create_user": True,
        "send_invitation": True,
    }
    r = client.post("/members", json=payload, headers=world.h["admin"])
    assert r.status_code == 201, r.text
    m_data = r.json()
    assert m_data["invitation_url"] is not None

    user_id = uuid.UUID(m_data["user_id"])
    user = db.get(User, user_id)
    assert user.invitation_token is not None
    assert user.account_status == "invited"

    token = user.invitation_token

    # 1. Validar token públicamente
    r_val = client.get(f"/auth/invitations/validate?token={token}")
    assert r_val.status_code == 200
    val_data = r_val.json()
    assert val_data["valid"] is True
    assert val_data["email"] == "invitado.flow@example.com"
    assert val_data["first_name"] == "Invitado"

    # 2. Aceptar invitación y fijar contraseña
    new_pw = "Mi-Nueva-Contraseña-123"
    r_accept = client.post("/auth/invitations/accept", json={"token": token, "password": new_pw, "accept_terms": True})
    assert r_accept.status_code == 200
    tokens = r_accept.json()
    assert "access_token" in tokens

    # 3. La sesión JWT funciona inmediatamente
    client_auth = {"Authorization": f"Bearer {tokens['access_token']}"}
    r_me = client.get("/auth/me", headers=client_auth)
    assert r_me.status_code == 200
    me_data = r_me.json()
    assert me_data["email"] == "invitado.flow@example.com"

    # 4. En la base de datos la cuenta ya no tiene invitación pendiente
    db.refresh(user)
    assert user.invitation_accepted_at is not None
    assert user.account_status == "active"

    # 5. Intentar reutilizar la invitación falla con 400
    r_reuse = client.post("/auth/invitations/accept", json={"token": token, "password": "Otra-Password-123", "accept_terms": True})
    assert r_reuse.status_code == 400


def test_14_multi_tenant_isolation(client, world):
    """14. Aislamiento multi-tenant: Admin A solo ve usuarios de su gimnasio y no puede acceder a los del B."""
    # Crear un usuario exclusivo en gimnasio B
    client.post(
        "/members",
        json={"first_name": "SocioB", "last_name": "TenantB", "email": "socio.b@example.com", "create_user": True, "password": "Password-Segura-123"},
        headers=world.h["admin_b"],
    )

    # Admin A lista usuarios
    r_a = client.get("/users?q=socio.b", headers=world.h["admin"])
    assert r_a.status_code == 200
    assert len(r_a.json()) == 0  # No debe aparecer en la lista de A

    # Admin B sí lo ve
    r_b = client.get("/users?q=socio.b", headers=world.h["admin_b"])
    assert r_b.status_code == 200
    assert len(r_b.json()) == 1

    # Admin A intenta ver por ID al usuario de B -> 404
    user_b_id = r_b.json()[0]["id"]
    r_get = client.get(f"/users/{user_b_id}", headers=world.h["admin"])
    assert r_get.status_code == 404
