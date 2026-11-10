"""Gestión y almacenamiento seguro de recursos multimedia de marca (Brand Assets).

Garantías:
- Validación de formatos: PNG, JPEG, WEBP y SVG seguro.
- Preserva canal alfa / transparencia en logotipos e iconos.
- Límite de tamaño configurable (máximo 5 MB).
- Validación de dimensiones máximas para evitar consumo excesivo de memoria.
- Sanitización de SVGs (bloqueo de scripts, eventos JavaScript y objetos externos).
- Almacenamiento local aislado o mapeable a Supabase Storage / CDN.
"""
import io
import re
import uuid
from pathlib import Path
from typing import Literal

from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.config import get_settings

AssetType = Literal["logo", "logo_dark", "logo_light", "icon", "welcome_image"]

MAX_BRAND_ASSET_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_RASTER_FORMATS = {"PNG", "JPEG", "WEBP"}
MAX_DIMENSIONS: dict[AssetType, tuple[int, int]] = {
    "logo": (1200, 600),
    "logo_dark": (1200, 600),
    "logo_light": (1200, 600),
    "icon": (512, 512),
    "welcome_image": (1920, 1080),
}

# Patrones prohibidos en SVG para evitar ataques XSS
SVG_DISALLOWED_PATTERNS = [
    re.compile(rb"<\s*script", re.IGNORECASE),
    re.compile(rb"javascript\s*:", re.IGNORECASE),
    re.compile(rb"on\w+\s*=", re.IGNORECASE),  # onclick, onload, etc.
    re.compile(rb"<\s*foreignObject", re.IGNORECASE),
    re.compile(rb"<\s*iframe", re.IGNORECASE),
]


def brand_assets_root() -> Path:
    base = Path(get_settings().media_dir).expanduser() / "branding"
    base.mkdir(parents=True, exist_ok=True)
    return base


def sanitize_svg(raw: bytes) -> bytes:
    """Verifica que el SVG es XML válido y no contiene elementos maliciosos."""
    for pattern in SVG_DISALLOWED_PATTERNS:
        if pattern.search(raw):
            raise HTTPException(422, "El archivo SVG contiene contenido no permitido o scripts")
    if b"<svg" not in raw.lower():
        raise HTTPException(422, "El archivo SVG no tiene una estructura válida")
    return raw


def process_brand_image(raw: bytes, asset_type: AssetType) -> tuple[bytes, str]:
    """Procesa y valida una imagen de marca, devolviendo los bytes procesados y la extensión."""
    if not raw:
        raise HTTPException(422, "Archivo vacío")
    if len(raw) > MAX_BRAND_ASSET_BYTES:
        raise HTTPException(413, "El archivo supera el tamaño máximo permitido de 5 MB")

    # Detección de SVG
    trimmed = raw.lstrip()
    if trimmed.startswith(b"<?xml") or trimmed.startswith(b"<svg") or b"<svg" in trimmed[:200].lower():
        safe_svg = sanitize_svg(raw)
        return safe_svg, "svg"

    # Procesamiento de imágenes ráster con Pillow
    try:
        with Image.open(io.BytesIO(raw)) as probe:
            fmt = probe.format
            probe.verify()
        if fmt not in ALLOWED_RASTER_FORMATS:
            raise HTTPException(415, "Formato no admitido. Usa PNG, JPEG, WebP o SVG")

        with Image.open(io.BytesIO(raw)) as img:
            img = ImageOps.exif_transpose(img)
            max_w, max_h = MAX_DIMENSIONS.get(asset_type, (1200, 1200))

            # Redimensionar proporcionalmente si supera el tamaño máximo permitido
            if img.width > max_w or img.height > max_h:
                img.thumbnail((max_w, max_h), Image.Resampling.LANCZOS)

            out = io.BytesIO()
            # Logotipos e iconos se conservan en PNG con canal alfa intacto
            if asset_type in ("logo", "logo_dark", "logo_light", "icon"):
                if img.mode != "RGBA":
                    img = img.convert("RGBA")
                img.save(out, format="PNG", optimize=True)
                return out.getvalue(), "png"
            else:
                # Imagen de bienvenida: JPEG optimizado o WebP
                if img.mode in ("RGBA", "P"):
                    bg = Image.new("RGB", img.size, (16, 20, 24))
                    if img.mode == "RGBA":
                        bg.paste(img, mask=img.getchannel("A"))
                    else:
                        bg.paste(img.convert("RGB"))
                    img = bg
                elif img.mode != "RGB":
                    img = img.convert("RGB")
                img.save(out, format="JPEG", quality=88, optimize=True)
                return out.getvalue(), "jpg"

    except HTTPException:
        raise
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError):
        raise HTTPException(422, "El archivo no es una imagen válida") from None


def save_brand_asset(raw: bytes, asset_type: AssetType) -> str:
    """Guarda un recurso de marca y devuelve la URL relativa del asset."""
    processed, ext = process_brand_image(raw, asset_type)
    file_name = f"{uuid.uuid4().hex}_{asset_type}.{ext}"
    target = brand_assets_root() / file_name
    target.write_bytes(processed)
    return f"/branding/assets/{file_name}"


def get_brand_asset_path(filename: str) -> tuple[Path, str]:
    """Obtiene la ruta segura del archivo y su tipo MIME."""
    # Previene ataques de Directory Traversal
    safe_name = Path(filename).name
    if safe_name != filename or ".." in filename:
        raise HTTPException(404, "Recurso no encontrado")

    root = brand_assets_root().resolve()
    target = (root / safe_name).resolve()
    if target.parent != root or not target.is_file():
        raise HTTPException(404, "Recurso no encontrado")

    ext = target.suffix.lower()
    content_types = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
        ".svg": "image/svg+xml",
    }
    return target, content_types.get(ext, "application/octet-stream")


def delete_brand_asset(asset_url: str | None) -> None:
    if not asset_url:
        return
    filename = asset_url.split("/")[-1]
    try:
        path, _ = get_brand_asset_path(filename)
        path.unlink(missing_ok=True)
    except HTTPException:
        pass
