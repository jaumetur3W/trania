import json

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile

from app.core import audit
from app.core.deps import DbSession, require
from app.core.permissions import Permission
from app.core.tenancy import member_of
from app.models import User
from app.modules.portability import service
from app.modules.portability.parser import MAX_BYTES, CsvFormatError

router = APIRouter(tags=["portability"])
SELF = Depends(require(Permission.WORKOUTS_SELF))


def _me(db, user: User):
    m = member_of(db, user)
    if m is None or m.status != "active":
        raise HTTPException(403, "Tu cuenta no está vinculada a un socio activo")
    return m


@router.post("/me/history/import", response_model=service.ImportResult, tags=["me"])
def import_history(db: DbSession, file: UploadFile = File(...), unit: str = Form("kg"), exercise_map: str | None = Form(None),
                   user: User = SELF) -> service.ImportResult:
    """Importa un CSV de Hevy/Strong (fecha, ejercicio, peso, repeticiones, RPE) al historial del socio. Idempotente."""
    member = _me(db, user)
    data = file.file.read(MAX_BYTES + 1)
    mapping = None
    if exercise_map:
        try:
            mapping = json.loads(exercise_map)
            if not isinstance(mapping, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in mapping.items()):
                raise ValueError
        except ValueError:
            raise HTTPException(422, "exercise_map debe ser un objeto JSON {nombre_en_el_csv: id_de_ejercicio}") from None
    try:
        result = service.import_history(db, member, data, unit, mapping)
    except CsvFormatError as exc:
        raise HTTPException(422, str(exc)) from None
    audit.record(db, action="history.import", entity_type="member", entity_id=member.id, actor_user_id=user.id, gym_id=member.gym_id,
                 details={"workouts": result.workouts_imported, "sets": result.sets_imported})
    db.commit()
    return result


@router.get("/me/history/export", tags=["me"])
def export_history(db: DbSession, format: str = Query("json", pattern="^(json|csv)$"), user: User = SELF) -> Response:
    """Todo el historial de entrenamiento del socio en JSON o CSV (portabilidad, RGPD art. 20)."""
    member = _me(db, user)
    audit.record(db, action="history.export", entity_type="member", entity_id=member.id, actor_user_id=user.id, gym_id=member.gym_id,
                 details={"format": format})
    db.commit()
    if format == "csv":
        body, media = service.export_csv(db, member), "text/csv; charset=utf-8"
    else:
        body, media = service.export_json(db, member), "application/json"
    return Response(body, media_type=media, headers={"Content-Disposition": f'attachment; filename="trania-historial.{format}"'})
