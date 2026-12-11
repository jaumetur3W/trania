"""Prepara las ilustraciones y los textos en español de RepDB (https://github.com/RepDB/exercise-dataset).

Descarga el ZIP oficial del dataset gratuito (o usa uno ya descargado con --zip) y deja en
`backend/app/static/exercises/` SOLO lo que usa el catálogo de TranIA (engines/trania_engines/data/repdb_map.json):

  · `<id>-<pose>.webp`    ilustración 512 px (pose: start, peak o main)
  · `<id>-<pose>-t.webp`  miniatura 160 px para listas
  · `repdb_es.json`       instrucciones y consejos de forma en español, por slug del catálogo

La licencia (término 3) no permite republicar el dataset ni derivados, así que esa carpeta está en .gitignore:
se genera en local, en CI y en el despliegue. En ejecución la app no llama a ningún servicio externo.

    python backend/scripts/fetch_repdb.py            # descarga y genera
    python backend/scripts/fetch_repdb.py --zip x.zip
"""
import argparse
import io
import json
import sys
import urllib.request
import zipfile
from pathlib import Path

from PIL import Image

ZIP_URL = "https://cdn.repdb.co/repdb-assets/site/repdb-free.zip"
ROOT = Path(__file__).resolve().parents[2]
MAP_FILE = ROOT / "engines" / "trania_engines" / "data" / "repdb_map.json"
OUT_DIR = ROOT / "backend" / "app" / "static" / "exercises"
THUMB_PX = 160
ATTRIBUTION = "Exercise data by RepDB (repdb.co)"


def _open_zip(path: Path | None) -> zipfile.ZipFile:
    if path is not None:
        return zipfile.ZipFile(path)
    print(f"Descargando {ZIP_URL} …")
    req = urllib.request.Request(ZIP_URL, headers={"User-Agent": "trania-asset-fetch"})
    with urllib.request.urlopen(req, timeout=120) as resp:  # noqa: S310 - URL fija y https
        return zipfile.ZipFile(io.BytesIO(resp.read()))


def _webp(data: bytes, size: int | None, quality: int = 82) -> bytes:
    with Image.open(io.BytesIO(data)) as img:
        img = img.convert("RGBA") if img.mode in ("RGBA", "LA", "P") else img.convert("RGB")
        if size and max(img.size) > size:
            img.thumbnail((size, size), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        img.save(out, "WEBP", quality=quality, method=6)
        return out.getvalue()


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")  # consolas de Windows (cp1252)
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--zip", type=Path, help="ZIP de RepDB ya descargado (si no, se descarga)")
    args = ap.parse_args()

    mapping: dict[str, str] = json.loads(MAP_FILE.read_text("utf-8"))["map"]
    z = _open_zip(args.zip)
    es = {e["id"]: e for e in json.loads(z.read("free.es.json"))["exercises"]}
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    result: dict[str, dict] = {}
    missing: list[str] = []
    for slug, rid in sorted(mapping.items()):
        ex = es.get(rid)
        poses = (ex or {}).get("images", {}).get("flat", [])
        if not ex or not poses:
            missing.append(f"{slug} → {rid}")
            continue
        for pose in poses:
            raw = z.read(f"images/flat/{rid}-{pose}.webp")
            (OUT_DIR / f"{rid}-{pose}.webp").write_bytes(_webp(raw, 512))
            (OUT_DIR / f"{rid}-{pose}-t.webp").write_bytes(_webp(raw, THUMB_PX, 80))
        result[slug] = {"repdb_id": rid, "poses": poses, "instructions": ex.get("instructions", []), "tips": ex.get("tips", [])}

    (OUT_DIR / "repdb_es.json").write_text(
        json.dumps({"attribution": ATTRIBUTION, "exercises": result}, ensure_ascii=False, indent=1), "utf-8")
    (OUT_DIR / "ATTRIBUTION.txt").write_text(f"{ATTRIBUTION}\nhttps://repdb.co\n", "utf-8")

    size = sum(f.stat().st_size for f in OUT_DIR.glob("*.webp")) / 1024
    print(f"{len(result)} ejercicios · {len(list(OUT_DIR.glob('*.webp')))} imágenes · {size:.0f} KB → {OUT_DIR}")
    if missing:
        print("SIN datos en RepDB:", *missing, sep="\n  ", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
