"""Almacén de fotos de perfil.

Garantías: el contenido se valida decodificándolo con Pillow (no se confía en la extensión ni en el
Content-Type), se limita el tamaño y los píxeles, se corrige la orientación, se redimensiona y se
re-codifica a JPEG SIN metadatos (EXIF puede contener la ubicación). Los nombres de fichero se generan
en el servidor, por lo que no hay rutas controladas por el usuario. Los ficheros no se sirven de forma
pública: solo a través de endpoints autenticados.
"""
import io
import uuid
from pathlib import Path

from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.config import get_settings

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
MAX_SIDE = 512
MAX_PIXELS = 25_000_000
Image.MAX_IMAGE_PIXELS = MAX_PIXELS  # protege de «bombas de descompresión»


def media_root() -> Path:
    root = Path(get_settings().media_dir).expanduser()
    root.mkdir(parents=True, exist_ok=True)
    return root


def process_image(raw: bytes) -> bytes:
    if not raw:
        raise HTTPException(422, "Archivo vacío")
    if len(raw) > get_settings().max_photo_bytes:
        raise HTTPException(413, f"La foto supera el máximo de {get_settings().max_photo_bytes // 1024 // 1024} MB")
    try:
        with Image.open(io.BytesIO(raw)) as probe:
            fmt = probe.format
            probe.verify()                       # comprueba la integridad sin decodificar todo
        if fmt not in ALLOWED_FORMATS:
            raise HTTPException(415, "Formato no admitido: usa JPEG, PNG o WebP")
        with Image.open(io.BytesIO(raw)) as img:
            img = ImageOps.exif_transpose(img)   # respeta la rotación antes de descartar los metadatos
            img = img.convert("RGBA") if img.mode in ("RGBA", "LA", "P") else img.convert("RGB")
            if img.mode == "RGBA":               # JPEG no tiene transparencia: se compone sobre blanco
                bg = Image.new("RGB", img.size, (255, 255, 255))
                bg.paste(img, mask=img.getchannel("A"))
                img = bg
            img = ImageOps.fit(img, (MAX_SIDE, MAX_SIDE)) if min(img.size) > MAX_SIDE else img
            if max(img.size) > MAX_SIDE:
                img.thumbnail((MAX_SIDE, MAX_SIDE))
            out = io.BytesIO()
            img.save(out, "JPEG", quality=85, optimize=True)   # sin exif=...: no se conserva ningún metadato
            return out.getvalue()
    except HTTPException:
        raise
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError, SyntaxError):
        raise HTTPException(422, "El archivo no es una imagen válida") from None


def save_photo(raw: bytes) -> str:
    data = process_image(raw)
    name = f"{uuid.uuid4().hex}.jpg"
    (media_root() / name).write_bytes(data)
    return name


def photo_file(name: str | None) -> Path:
    """Ruta del fichero, comprobando que no sale de la carpeta de medios."""
    if not name:
        raise HTTPException(404, "Sin foto")
    root = media_root().resolve()
    path = (root / name).resolve()
    if path.parent != root or not path.is_file():
        raise HTTPException(404, "Sin foto")
    return path


def delete_photo_file(name: str | None) -> None:
    if not name:
        return
    try:
        photo_file(name).unlink(missing_ok=True)
    except HTTPException:
        pass
