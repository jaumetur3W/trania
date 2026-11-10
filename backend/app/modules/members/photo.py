import uuid

from fastapi import APIRouter, Depends, Response, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select

from app.core import audit
from app.core.deps import CurrentUser, DbSession, require
from app.core.media import delete_photo_file, photo_file, save_photo
from app.core.permissions import Permission
from app.core.tenancy import member_of
from app.models import Member, User
from app.modules.members.router import _visible as visible_member

router = APIRouter(tags=["photos"])
HEADERS = {"Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff"}


def _serve(name: str | None) -> FileResponse:
    return FileResponse(photo_file(name), media_type="image/jpeg", headers=HEADERS)


def _release(db, name: str | None) -> None:
    """Borra el fichero solo si ya no lo referencia ni un socio ni un usuario."""
    if not name:
        return
    in_use = db.scalar(select(Member.id).where(Member.photo_path == name).limit(1)) or \
        db.scalar(select(User.id).where(User.avatar_path == name).limit(1))
    if not in_use:
        delete_photo_file(name)


def _read(file: UploadFile, limit: int) -> bytes:
    return file.file.read(limit + 1)  # un byte de más basta para detectar el exceso sin cargar todo en memoria


@router.put("/members/{member_id}/photo", status_code=204)
def set_member_photo(member_id: uuid.UUID, file: UploadFile, db: DbSession,
                     actor: User = Depends(require(Permission.MEMBERS_UPDATE))) -> Response:
    from app.core.config import get_settings

    m = visible_member(db, actor, member_id)
    new = save_photo(_read(file, get_settings().max_photo_bytes))
    old, m.photo_path = m.photo_path, new
    db.flush()
    _release(db, old)
    audit.record(db, action="member.photo_set", entity_type="member", entity_id=m.id, actor_user_id=actor.id, gym_id=m.gym_id)
    db.commit()
    return Response(status_code=204)


@router.get("/members/{member_id}/photo")
def get_member_photo(member_id: uuid.UUID, db: DbSession,
                     actor: User = Depends(require(Permission.MEMBERS_READ))) -> FileResponse:
    return _serve(visible_member(db, actor, member_id).photo_path)


@router.delete("/members/{member_id}/photo", status_code=204)
def delete_member_photo(member_id: uuid.UUID, db: DbSession,
                        actor: User = Depends(require(Permission.MEMBERS_UPDATE))) -> Response:
    m = visible_member(db, actor, member_id)
    old, m.photo_path = m.photo_path, None
    db.flush()
    _release(db, old)
    audit.record(db, action="member.photo_delete", entity_type="member", entity_id=m.id, actor_user_id=actor.id, gym_id=m.gym_id)
    db.commit()
    return Response(status_code=204)


# ---- foto propia (cualquier rol). Si la cuenta está vinculada a una ficha de socio, comparten foto.
@router.put("/me/photo", status_code=204, tags=["me"])
def set_my_photo(file: UploadFile, db: DbSession, user: CurrentUser) -> Response:
    from app.core.config import get_settings

    new = save_photo(_read(file, get_settings().max_photo_bytes))
    mine = member_of(db, user)
    olds = {user.avatar_path, mine.photo_path if mine else None}
    user.avatar_path = new
    if mine:
        mine.photo_path = new
    db.flush()
    for old in olds:
        _release(db, old)
    audit.record(db, action="user.photo_set", entity_type="user", entity_id=user.id, actor_user_id=user.id, gym_id=user.gym_id)
    db.commit()
    return Response(status_code=204)


@router.get("/me/photo", tags=["me"])
def get_my_photo(db: DbSession, user: CurrentUser) -> FileResponse:
    mine = member_of(db, user)
    return _serve(user.avatar_path or (mine.photo_path if mine else None))


@router.delete("/me/photo", status_code=204, tags=["me"])
def delete_my_photo(db: DbSession, user: CurrentUser) -> Response:
    mine = member_of(db, user)
    olds = {user.avatar_path, mine.photo_path if mine else None}
    user.avatar_path = None
    if mine:
        mine.photo_path = None
    db.flush()
    for old in olds:
        _release(db, old)
    audit.record(db, action="user.photo_delete", entity_type="user", entity_id=user.id, actor_user_id=user.id, gym_id=user.gym_id)
    db.commit()
    return Response(status_code=204)
