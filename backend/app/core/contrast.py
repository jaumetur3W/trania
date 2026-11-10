"""Cálculo y validación de ratios de contraste y accesibilidad WCAG 2.1 (AA / AAA)."""
import re
from typing import Any

HEX_REGEX = re.compile(r"^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")


def is_valid_hex_color(hex_color: str | None) -> bool:
    if not hex_color or not isinstance(hex_color, str):
        return False
    return bool(HEX_REGEX.match(hex_color.strip()))


def parse_hex_to_rgb(hex_color: str) -> tuple[int, int, int]:
    clean = hex_color.strip().lstrip("#")
    if len(clean) == 3:
        clean = "".join(c * 2 for c in clean)
    elif len(clean) == 8:
        clean = clean[:6]  # ignorar canal alfa para luminancia base
    if len(clean) != 6:
        raise ValueError(f"Color HEX no válido: {hex_color}")
    return int(clean[0:2], 16), int(clean[2:4], 16), int(clean[4:6], 16)


def calculate_relative_luminance(hex_color: str) -> float:
    """Calcula la luminancia relativa según la especificación WCAG 2.1."""
    r, g, b = parse_hex_to_rgb(hex_color)
    components = []
    for c in (r, g, b):
        c_norm = c / 255.0
        if c_norm <= 0.03928:
            components.append(c_norm / 12.92)
        else:
            components.append(((c_norm + 0.055) / 1.055) ** 2.4)
    return 0.2126 * components[0] + 0.7152 * components[1] + 0.0722 * components[2]


def calculate_contrast_ratio(color1: str, color2: str) -> float:
    """Calcula el ratio de contraste entre dos colores (entre 1.0 y 21.0)."""
    try:
        lum1 = calculate_relative_luminance(color1)
        lum2 = calculate_relative_luminance(color2)
    except Exception:
        return 1.0
    lighter = max(lum1, lum2)
    darker = min(lum1, lum2)
    ratio = (lighter + 0.05) / (darker + 0.05)
    return round(ratio, 2)


def evaluate_contrast(text_color: str, bg_color: str) -> dict[str, Any]:
    ratio = calculate_contrast_ratio(text_color, bg_color)
    is_wcag_aa = ratio >= 4.5
    is_wcag_aa_large = ratio >= 3.0
    is_wcag_aaa = ratio >= 7.0

    if is_wcag_aaa:
        level = "AAA (Excelente)"
    elif is_wcag_aa:
        level = "AA (Cumple)"
    elif is_wcag_aa_large:
        level = "AA Large (Solo texto grande)"
    else:
        level = "Inaccesible (Bajo contraste)"

    return {
        "text_color": text_color,
        "bg_color": bg_color,
        "ratio": ratio,
        "wcag_aa": is_wcag_aa,
        "wcag_aa_large": is_wcag_aa_large,
        "wcag_aaa": is_wcag_aaa,
        "level": level,
        "warning": None if is_wcag_aa else f"Ratio {ratio}:1 inferior al mínimo recomendado WCAG AA (4.5:1)",
    }


def validate_branding_accessibility(
    *,
    text_primary: str,
    text_secondary: str,
    background: str,
    surface: str,
    button_primary: str,
    button_primary_text: str,
) -> dict[str, Any]:
    """Genera informe completo de accesibilidad y contraste de los tokens de color."""
    text_on_bg = evaluate_contrast(text_primary, background)
    text_sec_on_bg = evaluate_contrast(text_secondary, background)
    text_on_surface = evaluate_contrast(text_primary, surface)
    btn_text_on_btn = evaluate_contrast(button_primary_text, button_primary)

    warnings: list[str] = []
    for report, name in [
        (text_on_bg, "Texto principal sobre fondo"),
        (text_sec_on_bg, "Texto secundario sobre fondo"),
        (text_on_surface, "Texto principal sobre tarjeta"),
        (btn_text_on_btn, "Texto de botón sobre botón primario"),
    ]:
        if not report["wcag_aa"]:
            warnings.append(f"{name}: ratio {report['ratio']}:1 no alcanza WCAG AA (4.5:1)")

    return {
        "text_on_background": text_on_bg,
        "text_secondary_on_background": text_sec_on_bg,
        "text_on_surface": text_on_surface,
        "button_text_on_button": btn_text_on_btn,
        "overall_accessible": len(warnings) == 0,
        "warnings": warnings,
    }
