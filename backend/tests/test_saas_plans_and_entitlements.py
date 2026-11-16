from datetime import UTC, datetime, timedelta
import pytest
from sqlalchemy import select

from app.core.permissions import Role
from app.models import AuditLog, BodyMeasurement, Gym, GymPlanHistory, GymSaaSInvoice, RecoveryCheckin

PROFILE = {
    "goal": "strength",
    "experience_level": "intermediate",
    "days_per_week": 4,
    "session_minutes": 60,
    "health_data_consent": True,
    "height_cm": 182,
    "weight_kg": 82,
}


@pytest.fixture
def setup_saas_world(client, make_gym, make_user, auth):
    """Crea dos gimnasios con sus respectivos administradores y socios."""
    gym_free = make_gym(slug="gym-free", name="Gym Free", plan_tier="free")
    gym_other = make_gym(slug="gym-other", name="Gym Other", plan_tier="free")

    admin_free = make_user("admin-free@test.com", Role.ADMIN, gym_free)
    member_free = make_user("member-free@test.com", Role.MEMBER, gym_free)
    admin_other = make_user("admin-other@test.com", Role.ADMIN, gym_other)
    superadmin = make_user("super@test.com", Role.SUPERADMIN)

    h_admin_free = auth(admin_free.email)
    h_member_free = auth(member_free.email)
    h_admin_other = auth(admin_other.email)
    h_super = auth(superadmin.email)

    # Crear registro de socio para member_free
    client.post(
        "/members",
        json={"first_name": "Socio", "last_name": "Free", "sex": "male", "user_id": str(member_free.id)},
        headers=h_admin_free,
    )

    return type(
        "SaasWorld",
        (),
        {
            "gym_free": gym_free,
            "gym_other": gym_other,
            "admin_free": admin_free,
            "member_free": member_free,
            "admin_other": admin_other,
            "superadmin": superadmin,
            "h_admin_free": h_admin_free,
            "h_member_free": h_member_free,
            "h_admin_other": h_admin_other,
            "h_super": h_super,
        },
    )


# 1. Superadmin puede cambiar el plan de un gimnasio
def test_1_superadmin_can_change_gym_plan(client, setup_saas_world, db):
    w = setup_saas_world
    res = client.patch(
        f"/gyms/{w.gym_free.id}/plan-tier",
        json={"plan_tier": "pro", "plan_status": "active", "notes": "Asignado por superadmin"},
        headers=w.h_super,
    )
    assert res.status_code == 200
    data = res.json()
    assert data["plan_tier"] == "pro"
    assert data["plan_status"] == "active"

    # Verificar en DB con sesión limpia
    db.expire_all()
    gym = db.scalar(select(Gym).where(Gym.id == w.gym_free.id))
    assert gym.plan_tier == "pro"


# 2. Admin de gimnasio NO puede asignarse manualmente un plan sin autorización
def test_2_gym_admin_cannot_manually_set_own_plan(client, setup_saas_world, db):
    w = setup_saas_world
    # Intento de llamar al endpoint de plan-tier
    res = client.patch(
        f"/gyms/{w.gym_free.id}/plan-tier",
        json={"plan_tier": "elite"},
        headers=w.h_admin_free,
    )
    assert res.status_code == 403

    # Intento de enviar plan_tier en actualización general de gimnasio
    res2 = client.patch(
        f"/gyms/{w.gym_free.id}",
        json={"name": "Gym Free Modificado", "plan_tier": "elite"},
        headers=w.h_admin_free,
    )
    assert res2.status_code == 200

    # Comprobar que en DB sigue siendo free
    db.expire_all()
    gym = db.scalar(select(Gym).where(Gym.id == w.gym_free.id))
    assert gym.plan_tier == "free"


# 3. Gimnasio puede iniciar checkout de upgrade
def test_3_gym_can_initiate_upgrade_checkout(client, setup_saas_world):
    w = setup_saas_world
    res = client.post(
        f"/gyms/{w.gym_free.id}/subscription/checkout",
        json={"target_tier": "pro"},
        headers=w.h_admin_free,
    )
    assert res.status_code == 201
    data = res.json()
    assert data["target_tier"] == "pro"
    assert data["amount_cents"] == 4900
    assert data["currency"] == "EUR"
    assert "checkout_url" in data
    assert "id" in data


# 4. Pago confirmado activa el plan
def test_4_confirmed_payment_activates_plan(client, setup_saas_world, db):
    w = setup_saas_world
    chk_res = client.post(
        f"/gyms/{w.gym_free.id}/subscription/checkout",
        json={"target_tier": "pro"},
        headers=w.h_admin_free,
    )
    assert chk_res.status_code == 201
    chk_id = chk_res.json()["id"]

    # Simular confirmación de pasarela
    sim_res = client.post(
        f"/gyms/{w.gym_free.id}/subscription/checkout/{chk_id}/simulate",
        json={},
        headers=w.h_admin_free,
    )
    assert sim_res.status_code == 200
    assert sim_res.json()["plan_tier"] == "pro"

    # Verificar que el gimnasio ahora es PRO y existe factura
    db.expire_all()
    gym = db.scalar(select(Gym).where(Gym.id == w.gym_free.id))
    assert gym.plan_tier == "pro"
    assert gym.plan_status == "active"

    inv = db.scalar(select(GymSaaSInvoice).where(GymSaaSInvoice.gym_id == w.gym_free.id))
    assert inv is not None
    assert inv.plan_tier == "pro"
    assert inv.amount_cents == 4900
    assert inv.status == "paid"


# 5. Pago fallido o no completado deja el plan inalterado
def test_5_failed_or_incomplete_payment_leaves_plan_unchanged(client, setup_saas_world, db):
    w = setup_saas_world
    # Se inicia el checkout pero NUNCA se confirma
    chk_res = client.post(
        f"/gyms/{w.gym_free.id}/subscription/checkout",
        json={"target_tier": "elite"},
        headers=w.h_admin_free,
    )
    assert chk_res.status_code == 201

    # Verificar en DB que sigue en free
    db.expire_all()
    gym = db.scalar(select(Gym).where(Gym.id == w.gym_free.id))
    assert gym.plan_tier == "free"


# 6. Cambios de suscripción se reflejan en /auth/me y /gyms/{id}/subscription
def test_6_subscription_changes_reflected_in_me_and_detail(client, setup_saas_world):
    w = setup_saas_world
    # Antes del upgrade
    me_before = client.get("/auth/me", headers=w.h_member_free).json()
    assert me_before["gym_plan_tier"] == "free"
    assert "wellness" not in me_before["gym_plan_features"]

    # Upgrade a PRO vía simulación
    chk = client.post(
        f"/gyms/{w.gym_free.id}/subscription/checkout",
        json={"target_tier": "pro"},
        headers=w.h_admin_free,
    ).json()
    client.post(
        f"/gyms/{w.gym_free.id}/subscription/checkout/{chk['id']}/simulate",
        json={},
        headers=w.h_admin_free,
    )

    # Después del upgrade
    me_after = client.get("/auth/me", headers=w.h_member_free).json()
    assert me_after["gym_plan_tier"] == "pro"
    assert "wellness" in me_after["gym_plan_features"]
    assert "explainability" in me_after["gym_plan_features"]
    assert "coach" not in me_after["gym_plan_features"]

    sub_detail = client.get(f"/gyms/{w.gym_free.id}/subscription", headers=w.h_admin_free).json()
    assert sub_detail["plan_tier"] == "pro"
    assert sub_detail["price_cents"] == 4900
    assert "wellness" in sub_detail["features"]
    assert len(sub_detail["invoices"]) >= 1


# 7. Socio de gimnasio FREE no puede acceder a endpoints de Wellness ni Intelligence
def test_7_free_gym_member_blocked_from_wellness(client, setup_saas_world):
    w = setup_saas_world
    # PUT measurement -> 403 por falta de wellness
    res_meas = client.put(
        "/me/measurements",
        json={"weight_kg": 81.5},
        headers=w.h_member_free,
    )
    assert res_meas.status_code == 403
    assert "wellness" in res_meas.json()["detail"].lower()

    # GET measurements
    assert client.get("/me/measurements", headers=w.h_member_free).status_code == 403

    # PUT recovery checkin
    res_rec = client.put(
        "/me/recovery",
        json={"sleep_hours": 7.5, "sleep_quality": 4, "soreness": 2, "stress": 2, "energy": 4},
        headers=w.h_member_free,
    )
    assert res_rec.status_code == 403

    # GET adaptation
    assert client.get("/me/adaptation", headers=w.h_member_free).status_code == 403


# 8. Socio de gimnasio PRO sí puede usar Wellness
def test_8_pro_gym_member_allowed_in_wellness(client, setup_saas_world):
    w = setup_saas_world
    # Cambiar a PRO
    client.patch(
        f"/gyms/{w.gym_free.id}/plan-tier",
        json={"plan_tier": "pro"},
        headers=w.h_super,
    )

    # Ahora sí se permite guardar el perfil deportivo
    assert client.put("/me/sport-profile", json=PROFILE, headers=w.h_member_free).status_code == 200

    # Registrar medida
    res_m = client.put("/me/measurements", json={"weight_kg": 82.0}, headers=w.h_member_free)
    assert res_m.status_code == 200

    # Registrar recuperación
    res_r = client.put(
        "/me/recovery",
        json={"sleep_hours": 8.0, "sleep_quality": 4, "soreness": 2, "stress": 2, "energy": 4},
        headers=w.h_member_free,
    )
    assert res_r.status_code == 200
    assert "score" in res_r.json()


# 9. Socio de gimnasio ELITE sí puede usar Wellness
def test_9_elite_gym_member_allowed_in_wellness(client, setup_saas_world):
    w = setup_saas_world
    # Cambiar a ELITE
    client.patch(
        f"/gyms/{w.gym_free.id}/plan-tier",
        json={"plan_tier": "elite"},
        headers=w.h_super,
    )

    assert client.put("/me/sport-profile", json=PROFILE, headers=w.h_member_free).status_code == 200
    res_m = client.put("/me/measurements", json={"weight_kg": 81.0}, headers=w.h_member_free)
    assert res_m.status_code == 200


# 10. Si el gimnasio baja a FREE, los datos de salud NO se borran
def test_10_wellness_data_preserved_when_gym_downgraded_to_free(client, setup_saas_world, db):
    w = setup_saas_world
    # 1. En PRO, guarda perfil, medidas y check-in
    client.patch(f"/gyms/{w.gym_free.id}/plan-tier", json={"plan_tier": "pro"}, headers=w.h_super)
    assert client.put("/me/sport-profile", json=PROFILE, headers=w.h_member_free).status_code == 200
    client.put("/me/measurements", json={"weight_kg": 83.5, "waist_cm": 84.0}, headers=w.h_member_free)
    client.put(
        "/me/recovery",
        json={"sleep_hours": 7.0, "sleep_quality": 3, "soreness": 3, "stress": 3, "energy": 3},
        headers=w.h_member_free,
    )

    # 2. Superadmin baja a FREE
    client.patch(f"/gyms/{w.gym_free.id}/plan-tier", json={"plan_tier": "free"}, headers=w.h_super)

    # 3. Comprobar que en PostgreSQL los datos siguen existiendo intactos
    db.expire_all()
    meas_count = db.query(BodyMeasurement).count()
    rec_count = db.query(RecoveryCheckin).count()
    assert meas_count >= 1
    assert rec_count >= 1

    # 4. El endpoint ahora bloquea
    assert client.get("/me/measurements", headers=w.h_member_free).status_code == 403


# 11. Al volver a PRO, los datos de salud son accesibles intactos
def test_11_wellness_data_accessible_again_when_reupgraded_to_pro(client, setup_saas_world):
    w = setup_saas_world
    # 1. En PRO, registrar
    client.patch(f"/gyms/{w.gym_free.id}/plan-tier", json={"plan_tier": "pro"}, headers=w.h_super)
    assert client.put("/me/sport-profile", json=PROFILE, headers=w.h_member_free).status_code == 200
    client.put("/me/measurements", json={"weight_kg": 85.2, "waist_cm": 86.0}, headers=w.h_member_free)

    # 2. Bajar a FREE -> 403
    client.patch(f"/gyms/{w.gym_free.id}/plan-tier", json={"plan_tier": "free"}, headers=w.h_super)
    assert client.get("/me/measurements", headers=w.h_member_free).status_code == 403

    # 3. Re-upgrade a PRO -> 200 y recupera el dato exacto guardado
    client.patch(f"/gyms/{w.gym_free.id}/plan-tier", json={"plan_tier": "pro"}, headers=w.h_super)
    list_res = client.get("/me/measurements", headers=w.h_member_free)
    assert list_res.status_code == 200
    items = list_res.json()
    assert len(items) >= 1
    assert any(item["weight_kg"] == 85.2 and item["waist_cm"] == 86.0 for item in items)


# 12. Backend bloquea llamadas directas no autorizadas (anti-bypass de cuotas)
def test_12_backend_anti_bypass_blocks_quota_excess(client, setup_saas_world, db):
    w = setup_saas_world
    # Gym Free tiene límite de 2 entrenadores
    for i in range(2):
        client.post(
            "/employees",
            json={
                "first_name": f"Trainer{i}",
                "last_name": "Test",
                "email": f"trainer{i}@test.com",
                "is_trainer": True,
            },
            headers=w.h_admin_free,
        )

    # Intentar crear un 3er entrenador sobrepasando la cuota -> 403
    res_excess = client.post(
        "/employees",
        json={
            "first_name": "Trainer3",
            "last_name": "Test",
            "email": "trainer3@test.com",
            "is_trainer": True,
        },
        headers=w.h_admin_free,
    )
    assert res_excess.status_code == 403
    assert "límite" in res_excess.json()["detail"].lower() or "cuota" in res_excess.json()["detail"].lower()


# 13. Aislamiento multi-tenant en endpoints de suscripción
def test_13_multi_tenant_isolation_on_subscription(client, setup_saas_world):
    w = setup_saas_world
    # Admin de gym_free intenta consultar la suscripción de gym_other -> 404 o 403
    res_get = client.get(
        f"/gyms/{w.gym_other.id}/subscription",
        headers=w.h_admin_free,
    )
    assert res_get.status_code in (403, 404)

    # Admin de gym_free intenta iniciar checkout para gym_other -> 403 o 404
    res_post = client.post(
        f"/gyms/{w.gym_other.id}/subscription/checkout",
        json={"target_tier": "pro"},
        headers=w.h_admin_free,
    )
    assert res_post.status_code in (403, 404)

    # Admin de gym_free intenta programar downgrade para gym_other -> 403 o 404
    res_down = client.post(
        f"/gyms/{w.gym_other.id}/subscription/downgrade",
        json={"target_tier": "free"},
        headers=w.h_admin_free,
    )
    assert res_down.status_code in (403, 404)


# 14. Las acciones auditadas quedan correctamente registradas
def test_14_audited_plan_changes_and_histories(client, setup_saas_world, db):
    w = setup_saas_world
    # Superadmin cambia plan con notas
    client.patch(
        f"/gyms/{w.gym_free.id}/plan-tier",
        json={"plan_tier": "elite", "notes": "Promo apertura 2026"},
        headers=w.h_super,
    )

    # Verificar registro en GymPlanHistory
    db.expire_all()
    hist = db.scalar(
        select(GymPlanHistory)
        .where(GymPlanHistory.gym_id == w.gym_free.id)
        .order_by(GymPlanHistory.created_at.desc())
    )
    assert hist is not None
    assert hist.from_tier == "free"
    assert hist.to_tier == "elite"
    assert hist.reason == "admin_grant"
    assert hist.notes == "Promo apertura 2026"

    # Verificar registro en AuditLog
    audit = db.scalar(
        select(AuditLog)
        .where(AuditLog.gym_id == w.gym_free.id)
        .order_by(AuditLog.created_at.desc())
    )
    assert audit is not None
    assert audit.action == "gym.update_plan_tier"
