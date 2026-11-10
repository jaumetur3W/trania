from datetime import date

from sqlalchemy import select

from app.core.permissions import Role
from app.models import BodyMeasurement, Member, RecoveryCheckIn, SportProfile


def test_rgpd_export_and_anonymize(client, make_gym, make_user, auth, db_session):
    gym = make_gym("gym-rgpd", "Gym RGPD")
    member_user = make_user("socio_rgpd@example.com", Role.MEMBER, gym)
    make_user("admin_rgpd@example.com", Role.ADMIN, gym)

    h_member = auth("socio_rgpd@example.com")
    h_admin = auth("admin_rgpd@example.com")

    # Crear socio vinculado
    member = Member(
        gym_id=gym.id,
        user_id=member_user.id,
        first_name="Carlos",
        last_name="García",
        email="socio_rgpd@example.com",
        phone="611223344",
        status="active",
        access_code="code-rgpd-test",
    )
    db_session.add(member)
    db_session.flush()

    # Añadir perfil deportivo y medidas corporales
    db_session.add(
        SportProfile(
            gym_id=gym.id,
            member_id=member.id,
            goal="strength",
            level="intermediate",
            days_per_week=3,
            session_minutes=45,
            health_data_consent_at=date.today(),
        )
    )
    db_session.add(
        BodyMeasurement(
            gym_id=gym.id,
            member_id=member.id,
            measured_on=date.today(),
            weight_kg=78.5,
            waist_cm=84.0,
        )
    )
    db_session.add(
        RecoveryCheckIn(
            gym_id=gym.id,
            member_id=member.id,
            checkin_on=date.today(),
            sleep_hours=7.5,
            sleep_quality=4,
            soreness=2,
            stress=2,
            energy=4,
            score=85,
        )
    )
    db_session.commit()

    # 1. Probar exportación de datos (Art. 20 RGPD) por el propio socio
    r_export = client.get("/me/export", headers=h_member)
    assert r_export.status_code == 200
    export_data = r_export.json()
    assert export_data["member_profile"]["first_name"] == "Carlos"
    assert export_data["member_profile"]["email"] == "socio_rgpd@example.com"
    assert export_data["sport_profile"]["goal"] == "strength"
    assert len(export_data["body_measurements"]) == 1
    assert export_data["body_measurements"][0]["weight_kg"] == 78.5
    assert len(export_data["recovery_checkins"]) == 1
    assert export_data["recovery_checkins"][0]["score"] == 85

    # 2. Probar exportación por el admin
    r_admin_export = client.get(f"/members/{member.id}/export", headers=h_admin)
    assert r_admin_export.status_code == 200
    assert r_admin_export.json()["member_profile"]["last_name"] == "García"

    # 3. Probar derecho al olvido / anonimización (Art. 17 RGPD)
    r_anon = client.post("/me/anonymize", headers=h_member)
    assert r_anon.status_code == 200
    assert r_anon.json()["status"] == "anonymized"

    # Verificar que el socio ha sido anonimizado en BD
    db_session.expire_all()
    m_after = db_session.get(Member, member.id)
    assert m_after.first_name == "Socio"
    assert "Anonimizado" in m_after.last_name
    assert m_after.phone is None
    assert m_after.status == "inactive"
    assert m_after.deleted_at is not None

    # Las medidas sensibles de salud y checkins se han suprimido
    measurements_count = len(db_session.scalars(select(BodyMeasurement).where(BodyMeasurement.member_id == member.id)).all())
    assert measurements_count == 0
    checkins_count = len(db_session.scalars(select(RecoveryCheckIn).where(RecoveryCheckIn.member_id == member.id)).all())
    assert checkins_count == 0
