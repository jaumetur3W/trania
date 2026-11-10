from fastapi import APIRouter, HTTPException
from sqlalchemy import text

from app import __version__
from app.core.deps import DbSession

router = APIRouter(prefix="/health", tags=["health"])


@router.get("")
def liveness() -> dict[str, str]:
    """El proceso está vivo (no toca la base de datos)."""
    return {"status": "ok", "version": __version__}


@router.get("/ready")
def readiness(db: DbSession) -> dict[str, str]:
    """El servicio puede atender peticiones (comprueba la base de datos)."""
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        raise HTTPException(503, "Base de datos no disponible") from None
    return {"status": "ready", "database": "ok"}
