from app.core.permissions import Role
from app.models import Employee, Member


def test_plan_usage_and_tier_update(client, make_gym, make_user, auth):
    gym = make_gym("gym-tier-test", "Gym Tier Test")
    make_user("root@example.com", Role.SUPERADMIN)
    make_user("admin@example.com", Role.ADMIN, gym)
    h_root = auth("root@example.com")
    h_admin = auth("admin@example.com")

    # Por defecto el gimnasio está en plan FREE
    r = client.get(f"/gyms/{gym.id}/plan-usage", headers=h_admin)
    assert r.status_code == 200
    data = r.json()
    assert data["plan_tier"] == "free"
    assert data["max_members"] == 50
    assert data["max_trainers"] == 2
    assert "intelligence" not in data["features"]

    # Admin no puede cambiar el plan comercial (solo SUPERADMIN)
    assert client.patch(f"/gyms/{gym.id}/plan-tier", json={"plan_tier": "pro"}, headers=h_admin).status_code == 403

    # SUPERADMIN actualiza el plan a PRO
    r = client.patch(f"/gyms/{gym.id}/plan-tier", json={"plan_tier": "pro"}, headers=h_root)
    assert r.status_code == 200
    assert r.json()["plan_tier"] == "pro"

    # Verificar plan usage tras la actualización
    r = client.get(f"/gyms/{gym.id}/plan-usage", headers=h_admin)
    assert r.status_code == 200
    assert r.json()["plan_tier"] == "pro"
    assert r.json()["max_members"] == 250
    assert "intelligence" in r.json()["features"]


def test_member_quota_enforced_on_free_tier(client, make_gym, make_user, auth, db_session):
    gym = make_gym("gym-quota-members", "Gym Quota Members")
    make_user("admin_quota@example.com", Role.ADMIN, gym)
    h = auth("admin_quota@example.com")

    # Simular que el gimnasio ya tiene 50 socios activos
    for i in range(50):
        db_session.add(
            Member(
                gym_id=gym.id,
                first_name="Socio",
                last_name=f"Num {i}",
                status="active",
                access_code=f"code-{i}-{gym.id}",
            )
        )
    db_session.commit()

    # Intentar crear el socio número 51 debe ser rechazado con 403
    r = client.post(
        "/members",
        json={"first_name": "Socio", "last_name": "Extra", "joined_at": "2026-11-10"},
        headers=h,
    )
    assert r.status_code == 403
    assert "Límite de socios alcanzado" in r.json()["detail"]


def test_trainer_quota_enforced_on_free_tier(client, make_gym, make_user, auth, db_session):
    gym = make_gym("gym-quota-trainers", "Gym Quota Trainers")
    make_user("admin_trainers@example.com", Role.ADMIN, gym)
    h = auth("admin_trainers@example.com")

    # Simular que ya tiene 2 entrenadores activos
    for i in range(2):
        db_session.add(
            Employee(
                gym_id=gym.id,
                first_name="Entrenador",
                last_name=f"Num {i}",
                is_trainer=True,
                is_active=True,
            )
        )
    db_session.commit()

    # Intentar dar de alta un tercer entrenador debe ser rechazado con 403
    r = client.post(
        "/employees",
        json={"first_name": "Entrenador", "last_name": "Extra", "is_trainer": True},
        headers=h,
    )
    assert r.status_code == 403
    assert "Límite de entrenadores alcanzado" in r.json()["detail"]
