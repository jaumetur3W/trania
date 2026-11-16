from fastapi import APIRouter

from app.core.deps import CurrentUser, DbSession
from app.modules.personal.service import provision_personal_space
from app.modules.users.schemas import UserOut, user_out

router = APIRouter(tags=["personal"])


@router.post("/me/personal/activate", response_model=UserOut, status_code=201)
def activate_personal_space(db: DbSession, user: CurrentUser) -> UserOut:
    """Empieza a entrenar sin gimnasio: crea tu espacio personal (privado, solo tuyo). Idempotente."""
    member = provision_personal_space(db, user)
    db.commit()
    db.refresh(user)
    return user_out(user, member_id=member.id, is_member=True)
