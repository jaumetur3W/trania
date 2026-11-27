"""La cadena de migraciones de Alembic: una sola cabeza, lineal, y sin renumerar lo que ya está en producción."""
from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory

BACKEND = Path(__file__).resolve().parent.parent

# Revisiones que YA se aplicaron en producción: su id está guardado en `alembic_version`. Si dos ramas numeran distinto la
# misma migración, el despliegue rompe («column … already exists») o se salta migraciones. NO renumerar: añadir al final.
APPLIED_IN_PRODUCTION = {
    "0024": "session_weekday",
    "0025": "terms_acceptance",
}


def _script() -> ScriptDirectory:
    cfg = Config(str(BACKEND / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND / "alembic"))
    return ScriptDirectory.from_config(cfg)


def test_una_sola_cabeza_y_cadena_lineal():
    script = _script()
    assert len(script.get_heads()) == 1, f"varias cabezas de migración: {script.get_heads()}"
    revs = list(script.walk_revisions())
    ids = [r.revision for r in revs]
    assert len(ids) == len(set(ids)), "ids de migración repetidos"
    assert all(r.down_revision is None or isinstance(r.down_revision, str) for r in revs), "hay migraciones de fusión"
    assert revs[0].revision == script.get_current_head()


def test_las_migraciones_ya_desplegadas_conservan_su_id():
    script = _script()
    for rev_id, name in APPLIED_IN_PRODUCTION.items():
        rev = script.get_revision(rev_id)
        assert rev is not None and Path(rev.path).name.endswith(f"_{rev_id}_{name}.py"), (
            f"la revisión {rev_id} ya no es «{name}»: esa migración se aplicó en producción con ese id; no la renumeres"
        )
