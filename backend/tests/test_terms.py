"""Alta con aceptación de términos y política de privacidad (fecha y versión guardadas)."""
import re
from pathlib import Path

from sqlalchemy import select

from app.core.legal import LEGAL_VERSION
from app.core.permissions import Role
from app.models import User

PW = "clave-larga-segura-1"


def _body(**over):
    return {"email": "nuevo@example.com", "password": PW, "first_name": "Ana", "last_name": "López", "account_type": "independent", **over}


def test_el_alta_exige_aceptar_los_terminos(client):
    r = client.post("/auth/register", json=_body())
    assert r.status_code == 422 and "términos" in r.text
    r = client.post("/auth/register", json=_body(accept_terms=False))
    assert r.status_code == 422
    assert client.post("/auth/login", data={"username": "nuevo@example.com", "password": PW}).status_code == 401   # no se creó nada


def test_se_guardan_fecha_y_version_aceptadas(client, db):
    assert client.post("/auth/register", json=_body(accept_terms=True)).status_code == 201
    u = db.scalar(select(User).where(User.email == "nuevo@example.com"))
    assert u.terms_accepted_at is not None and u.terms_version == LEGAL_VERSION

    assert client.post("/auth/register", json=_body(email="otra@example.com", accept_terms=True, terms_version="2026-01-01")).status_code == 201
    assert db.scalar(select(User.terms_version).where(User.email == "otra@example.com")) == "2026-01-01"


def test_activar_una_invitacion_tambien_exige_aceptarlos(client, make_gym, make_user, db):
    gym = make_gym()
    u = make_user("admin-inv@example.com", Role.ADMIN, gym)
    u.invitation_token, u.invitation_accepted_at = "token-de-prueba-123", None
    db.commit()
    body = {"token": "token-de-prueba-123", "password": PW}
    assert client.post("/auth/invitations/accept", json=body).status_code == 422
    r = client.post("/auth/invitations/accept", json={**body, "accept_terms": True})
    assert r.status_code == 200, r.text
    db.refresh(u)
    assert u.terms_accepted_at is not None and u.terms_version == LEGAL_VERSION


def test_la_version_de_los_textos_es_la_misma_en_servidor_web_y_movil():
    """Se guarda con cada aceptación: si web o móvil se quedan con otra versión, se guardaría una aceptación equivocada."""
    root = Path(__file__).resolve().parents[2]
    for rel in ("web/src/legal/entity.ts", "mobile/src/lib/legal.ts"):
        text = (root / rel).read_text(encoding="utf-8")
        found = re.search(r'LEGAL_VERSION\s*=\s*"([^"]+)"', text)
        assert found and found.group(1) == LEGAL_VERSION, f"{rel}: {found and found.group(1)} != {LEGAL_VERSION}"
