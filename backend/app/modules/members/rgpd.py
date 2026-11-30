import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.core import audit, media
from app.models import (
    BodyMeasurement,
    Booking,
    Exercise,
    HealthSample,
    HealthSyncConsent,
    Invoice,
    Member,
    Membership,
    NutritionTarget,
    Payment,
    PersonalRecord,
    RecoveryCheckIn,
    SportProfile,
    User,
    WorkoutLog,
)


def export_member_data(db: Session, member: Member) -> dict[str, Any]:
    """Artículo 20 RGPD: Portabilidad de los datos en formato estructurado JSON."""
    user = db.get(User, member.user_id) if member.user_id else None

    # Perfil deportivo
    sport_prof = db.scalar(select(SportProfile).where(SportProfile.member_id == member.id))
    sport_data = None
    if sport_prof:
        sport_data = {
            "goal": sport_prof.goal,
            "experience_level": getattr(sport_prof, "experience_level", None),
            "days_per_week": sport_prof.days_per_week,
            "session_minutes": sport_prof.session_minutes,
            "equipment": getattr(sport_prof, "equipment", []),
            "limitations": getattr(sport_prof, "limitations", []),
            "preferred_exercise_ids": [str(x) for x in (sport_prof.preferred_exercise_ids or [])],
            "disliked_exercise_ids": [str(x) for x in (sport_prof.disliked_exercise_ids or [])],
            "health_data_consent_at": (
                sport_prof.health_data_consent_at.isoformat()
                if sport_prof.health_data_consent_at
                else None
            ),
        }

    # Medidas antropométricas
    measurements = db.scalars(
        select(BodyMeasurement)
        .where(BodyMeasurement.member_id == member.id)
        .order_by(BodyMeasurement.measured_on.desc())
    ).all()
    measurements_data = [
        {
            "measured_on": m.measured_on.isoformat(),
            "weight_kg": float(m.weight_kg) if m.weight_kg is not None else None,
            "body_fat_pct": float(m.body_fat_pct) if m.body_fat_pct is not None else None,
            "waist_cm": float(m.waist_cm) if m.waist_cm is not None else None,
            "hip_cm": float(m.hip_cm) if m.hip_cm is not None else None,
            "neck_cm": float(m.neck_cm) if m.neck_cm is not None else None,
            "chest_cm": float(m.chest_cm) if m.chest_cm is not None else None,
            "arm_cm": float(m.arm_cm) if m.arm_cm is not None else None,
            "thigh_cm": float(m.thigh_cm) if m.thigh_cm is not None else None,
            "notes": m.notes,
        }
        for m in measurements
    ]

    # Check-ins de recuperación
    checkins = db.scalars(
        select(RecoveryCheckIn)
        .where(RecoveryCheckIn.member_id == member.id)
        .order_by(RecoveryCheckIn.checkin_on.desc())
    ).all()
    recovery_data = [
        {
            "checkin_on": c.checkin_on.isoformat(),
            "sleep_hours": float(c.sleep_hours),
            "sleep_quality": c.sleep_quality,
            "soreness": c.soreness,
            "stress": c.stress,
            "energy": c.energy,
            "resting_hr": c.resting_hr,
            "score": c.score,
        }
        for c in checkins
    ]

    health_data = [
        {"kind": h.kind, "day": h.sampled_on.isoformat(), "value": float(h.value), "source": h.source, "device": h.device}
        for h in db.scalars(select(HealthSample).where(HealthSample.member_id == member.id).order_by(HealthSample.sampled_on.desc()))
    ]

    # Marcas personales
    prs = db.scalars(
        select(PersonalRecord).where(PersonalRecord.member_id == member.id)
    ).all()
    prs_data = [
        {
            "exercise_id": str(p.exercise_id),
            "metric": p.metric,
            "value": float(p.value),
            "achieved_at": p.achieved_at.isoformat(),
        }
        for p in prs
    ]

    # Sesiones de entrenamiento realizadas
    workouts = db.scalars(
        select(WorkoutLog)
        .where(WorkoutLog.member_id == member.id)
        .order_by(WorkoutLog.started_at.desc())
        .limit(100)
    ).all()
    workouts_data = [
        {
            "id": str(w.id),
            "started_at": w.started_at.isoformat(),
            "ended_at": w.ended_at.isoformat() if w.ended_at else None,
            "status": w.status,
            "rating": w.rating,
            "notes": w.notes,
        }
        for w in workouts
    ]

    # Membresías
    memberships = db.scalars(
        select(Membership)
        .where(Membership.member_id == member.id)
        .order_by(Membership.start_date.desc())
    ).all()
    memberships_data = [
        {
            "id": str(ms.id),
            "category": ms.category,
            "status": ms.status,
            "start_date": ms.start_date.isoformat(),
            "end_date": ms.end_date.isoformat(),
            "price_cents": ms.price_cents,
        }
        for ms in memberships
    ]

    # Reservas de clases
    bookings = db.scalars(
        select(Booking)
        .where(Booking.member_id == member.id)
        .order_by(Booking.created_at.desc())
        .limit(100)
    ).all()
    bookings_data = [
        {
            "id": str(b.id),
            "schedule_id": str(b.schedule_id),
            "status": b.status,
            "created_at": b.created_at.isoformat(),
        }
        for b in bookings
    ]

    # Facturas
    invoices = db.scalars(
        select(Invoice)
        .join(Payment, Invoice.payment_id == Payment.id)
        .where(Payment.member_id == member.id)
        .order_by(Invoice.issued_at.desc())
    ).all()
    invoices_data = [
        {
            "number": inv.number,
            "issued_at": inv.issued_at.isoformat(),
            "total_cents": inv.total_cents,
            "tax_rate_bp": inv.tax_rate_bp,
        }
        for inv in invoices
    ]

    # Ejercicios que ha creado y siguen siendo suyos (los aprobados pasan al catálogo general sin autor)
    custom_data = [
        {"name": e.name, "description": e.description, "primary_muscle": e.primary_muscle, "equipment": e.equipment,
         "review_status": e.review_status, "created_at": e.created_at.isoformat()}
        for e in db.scalars(select(Exercise).where(Exercise.owner_member_id == member.id).order_by(Exercise.created_at))
    ]

    return {
        "export_metadata": {
            "exported_at": datetime.now(UTC).isoformat(),
            "format_version": "rgpd-1.0",
            "legal_basis": "RGPD Artículo 20 (Derecho a la portabilidad)",
        },
        "member_profile": {
            "id": str(member.id),
            "first_name": member.first_name,
            "last_name": member.last_name,
            "email": member.email,
            "phone": member.phone,
            "birth_date": member.birth_date.isoformat() if member.birth_date else None,
            "emergency_contact": member.emergency_contact,
            "status": member.status,
            "joined_at": member.joined_at.isoformat(),
            "left_at": member.left_at.isoformat() if member.left_at else None,
        },
        "account": {
            "id": str(user.id) if user else None,
            "email": user.email if user else None,
            "is_active": user.is_active if user else None,
        } if user else None,
        "sport_profile": sport_data,
        "custom_exercises": custom_data,
        "body_measurements": measurements_data,
        "recovery_checkins": recovery_data,
        "health_samples": health_data,
        "personal_records": prs_data,
        "workout_history": workouts_data,
        "memberships": memberships_data,
        "bookings": bookings_data,
        "invoices": invoices_data,
    }


def anonymize_member(db: Session, member: Member, actor_id: uuid.UUID) -> dict[str, Any]:
    """Artículo 17 RGPD: Derecho de supresión / al olvido.

    - Anonimiza datos personales identificativos del socio y del usuario vinculado.
    - Elimina fotos físicas de perfil.
    - Suprime datos corporales sensibles (medidas antropométricas y checkins).
    - Conserva las facturas y pagos con fines fiscales/legales (Art. 17.3.b RGPD)
      pero sin vincularlas a datos de contacto personales.
    - Registra el evento en auditoría.
    """
    anon_tag = member.id.hex[:8]

    # Borrar foto física de disco si existe
    if member.photo_path:
        media.delete_file_if_unreferenced(db, member.photo_path, Member.photo_path)
        member.photo_path = None

    # Anonimizar socio
    member.first_name = "Socio"
    member.last_name = f"Anonimizado_{anon_tag}"
    member.email = f"anonimizado_{anon_tag}@trania.local"
    member.phone = None
    member.emergency_contact = None
    member.notes = None
    member.status = "inactive"
    member.left_at = member.left_at or datetime.now(UTC).date()
    member.deleted_at = datetime.now(UTC)

    # Suprimir datos sensibles de salud/antropometría
    db.execute(delete(BodyMeasurement).where(BodyMeasurement.member_id == member.id))
    db.execute(delete(RecoveryCheckIn).where(RecoveryCheckIn.member_id == member.id))
    db.execute(delete(HealthSample).where(HealthSample.member_id == member.id))
    db.execute(delete(HealthSyncConsent).where(HealthSyncConsent.member_id == member.id))
    db.execute(delete(NutritionTarget).where(NutritionTarget.member_id == member.id))

    # Ejercicios propios: se conserva el nombre (el historial lo usa), se borra el texto libre y salen de la revisión
    db.execute(update(Exercise).where(Exercise.owner_member_id == member.id).values(description=None))
    db.execute(update(Exercise).where(Exercise.owner_member_id == member.id, Exercise.review_status == "pending")
               .values(review_status="rejected"))

    # Revocar y anonimizar perfil deportivo
    sport_prof = db.scalar(select(SportProfile).where(SportProfile.member_id == member.id))
    if sport_prof:
        sport_prof.limitations = []
        sport_prof.limitations_note = None

    # Anonimizar usuario vinculado si existe
    if member.user_id:
        user = db.get(User, member.user_id)
        if user:
            if user.avatar_path:
                media.delete_file_if_unreferenced(db, user.avatar_path, User.avatar_path)
                user.avatar_path = None
            user.email = f"anonimizado_{anon_tag}@trania.local"
            user.first_name = "Usuario"
            user.last_name = f"Anonimizado_{anon_tag}"
            user.is_active = False
            user.deleted_at = datetime.now(UTC)

    # Registrar en auditoría
    audit.record(
        db,
        action="rgpd.anonymize",
        entity_type="member",
        entity_id=member.id,
        actor_user_id=actor_id,
        gym_id=member.gym_id,
        details={"rgpd_basis": "Art. 17 RGPD (Supresión/Derecho al olvido)"},
    )
    db.commit()

    return {
        "status": "anonymized",
        "member_id": str(member.id),
        "anonymized_at": datetime.now(UTC).isoformat(),
        "message": (
            "Los datos personales y de salud del socio han sido anonimizados y suprimidos "
            "conforme al Artículo 17 del RGPD. Los registros contables y fiscales se conservan "
            "desvinculados según las obligaciones legales aplicables."
        ),
    }
